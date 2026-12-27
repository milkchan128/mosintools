//! WinPE 화면 그림과 애니메이션. 로고 조각이 진행률만큼 아래부터 쌓인다.
//! 새 Windows의 마무리 화면(src/core/mosaic.ts)과 같은 그림이다.
//! WinPE에 없을 수 있는 라이브러리를 피하려고 도형은 메모리에 직접 그리고 글자만 GDI로 쓴다.

use crate::disk::wide;
use crate::i18n;
use crate::ui::{Status, View};
use std::collections::HashMap;
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::RECT;
use windows_sys::Win32::Graphics::Gdi::*;

type Rgb = [f64; 3];

const fn hex(value: u32) -> Rgb {
    [(value >> 16) as f64, (value >> 8 & 0xff) as f64, (value & 0xff) as f64]
}

/* styles/tokens.css의 WinPE 색과 같은 값 */
const BG: Rgb = hex(0x000000);
const INK: Rgb = hex(0xf1f1f3);
const INK_2: Rgb = hex(0xb0b0b8);
const INK_3: Rgb = hex(0x92929c);
const TRACK: Rgb = hex(0x242427);
const ACCENT: Rgb = hex(0x7a4be0);
const ACCENT_INK: Rgb = hex(0xbca2f7);
const DANGER: Rgb = hex(0xc2383c);
const DANGER_INK: Rgb = hex(0xf58a8d);

/// 로고가 완성되고 내용이 나타나기 시작하는 시각(ms)
const INTRO: f64 = 1250.0;
/// 조각이 떨어지는 시간, 내려앉은 뒤 빛이 가시는 시간, 걷히는 시간(ms)
const FALL: f64 = 900.0;
const GLOW: f64 = 1400.0;
pub const LEAVE: f64 = 1200.0;

/// 로고(brand/mark.svg)와 조각의 모양
const POST: [(f64, f64); 4] = [(1.0, 2.0), (4.0, 5.0), (4.0, 14.0), (1.0, 14.0)];
const PIECE: [(f64, f64); 6] = [(0.0, 0.0), (3.0, 3.0), (6.0, 0.0), (6.0, 4.0), (3.0, 7.0), (0.0, 4.0)];
const CHECK: [(f64, f64); 3] = [(-3.6, 0.2), (-1.0, 2.8), (3.8, -2.6)];

fn mix(from: Rgb, to: Rgb, t: f64) -> Rgb {
    std::array::from_fn(|i| from[i] + (to[i] - from[i]) * t.clamp(0.0, 1.0))
}

/// `since`부터 `length` 동안 0에서 1로
fn phase(now: f64, since: f64, length: f64) -> f64 {
    ((now - since) / length).clamp(0.0, 1.0)
}

fn ease(t: f64) -> f64 {
    1.0 - (1.0 - t).powi(3)
}

/// 살짝 지나쳤다가 제자리로 돌아온다.
fn spring(t: f64) -> f64 {
    1.0 + 2.7 * (t - 1.0).powi(3) + 1.7 * (t - 1.0).powi(2)
}

fn noise(n: f64) -> f64 {
    let x = (n * 127.1 + 311.7).sin() * 43758.5453;
    x - x.floor()
}

/// 화면 크기와 상관없이 가로 640 기준으로 가운데에 배치한다.
const WIDTH: f64 = 640.0;

pub struct Layout {
    pub unit: f64,
    left: f64,
    top: f64,
}

pub fn layout(width: i32, height: i32) -> Layout {
    let (w, h) = (width as f64, height as f64);
    let unit = (h / 768.0).min(w / 760.0).max(0.5);
    Layout { unit, left: (w / unit - WIDTH) / 2.0, top: (h / unit - 520.0) / 2.0 + 20.0 }
}

pub fn button_rect(l: &Layout, i: usize) -> (f64, f64, f64, f64) {
    (l.left + i as f64 * 208.0, l.top + 470.0, 196.0, 44.0)
}

/// 메모리에 있는 화면 한 장
struct Canvas {
    dc: HDC,
    bitmap: HBITMAP,
    old: HGDIOBJ,
    pixels: *mut u32,
    width: i32,
    height: i32,
    fonts: HashMap<(i32, i32), HFONT>,
}

impl Canvas {
    fn new(width: i32, height: i32) -> Canvas {
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            let mut info: BITMAPINFO = std::mem::zeroed();
            info.bmiHeader = BITMAPINFOHEADER {
                biSize: size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                // 음수면 맨 위 줄부터 저장한다.
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB,
                ..std::mem::zeroed()
            };
            let mut bits = null_mut();
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            let old = SelectObject(dc, bitmap);
            SetBkMode(dc, TRANSPARENT as i32);
            // 메모리를 얻지 못하면 그리지 않는다. 화면이 비어도 설치는 계속된다.
            let (width, height) = if bits.is_null() { (0, 0) } else { (width, height) };
            Canvas { dc, bitmap, old, pixels: bits.cast(), width, height, fonts: HashMap::new() }
        }
    }

    fn buffer(&mut self) -> &mut [u32] {
        if self.pixels.is_null() {
            return &mut [];
        }
        unsafe { std::slice::from_raw_parts_mut(self.pixels, (self.width * self.height) as usize) }
    }

    /// 범위 안의 점마다 `cover`가 돌려준 만큼(0~1) 색을 덮는다.
    fn shade(&mut self, (l, t, r, b): (f64, f64, f64, f64), color: Rgb, cover: impl Fn(f64, f64) -> f64) {
        let (x0, x1) = ((l.floor() as i32).max(0), (r.ceil() as i32).min(self.width));
        let (y0, y1) = ((t.floor() as i32).max(0), (b.ceil() as i32).min(self.height));
        let width = self.width;
        let buffer = self.buffer();
        for y in y0..y1 {
            for x in x0..x1 {
                let amount = cover(x as f64 + 0.5, y as f64 + 0.5).clamp(0.0, 1.0);
                if amount > 0.0 {
                    let at = &mut buffer[(y * width + x) as usize];
                    *at = blend(*at, pack(color), (amount * 256.0) as u32);
                }
            }
        }
    }

    fn rect(&mut self, x: f64, y: f64, w: f64, h: f64, color: Rgb, alpha: f64) {
        let span = |p: f64, from: f64, to: f64| (p + 0.5).min(to) - (p - 0.5).max(from);
        self.shade((x, y, x + w, y + h), color, |px, py| {
            alpha * span(px, x, x + w).max(0.0) * span(py, y, y + h).max(0.0)
        });
    }

    fn disc(&mut self, x: f64, y: f64, radius: f64, color: Rgb, alpha: f64) {
        let r = radius + 1.0;
        self.shade((x - r, y - r, x + r, y + r), color, |px, py| {
            alpha * (radius + 0.5 - (px - x).hypot(py - y)).clamp(0.0, 1.0)
        });
    }

    /// 고리. `head`가 있으면 그 각도에서 뒤로 갈수록 흐려지는 꼬리로 그린다.
    fn ring(&mut self, x: f64, y: f64, radius: f64, thick: f64, color: Rgb, head: Option<f64>) {
        let r = radius + thick;
        self.shade((x - r, y - r, x + r, y + r), color, |px, py| {
            let (dx, dy) = (px - x, py - y);
            let edge = (thick / 2.0 + 0.5 - (dx.hypot(dy) - radius).abs()).clamp(0.0, 1.0);
            let tail = head.map_or(1.0, |head| 1.0 - (head - dy.atan2(dx)).rem_euclid(std::f64::consts::TAU) / 5.0);
            edge * tail.max(0.0)
        });
    }

    fn line(&mut self, a: (f64, f64), b: (f64, f64), thick: f64, color: Rgb) {
        let r = thick;
        let area = (a.0.min(b.0) - r, a.1.min(b.1) - r, a.0.max(b.0) + r, a.1.max(b.1) + r);
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let length = (dx * dx + dy * dy).max(1e-6);
        self.shade(area, color, |px, py| {
            let t = (((px - a.0) * dx + (py - a.1) * dy) / length).clamp(0.0, 1.0);
            thick / 2.0 + 0.5 - (px - a.0 - dx * t).hypot(py - a.1 - dy * t)
        });
    }

    /// 다각형. 점마다 4×4로 나눠 안쪽에 든 만큼 칠해 가장자리를 부드럽게 한다.
    fn polygon(&mut self, points: &[(f64, f64)], color: Rgb, alpha: f64) {
        let fold =
            |f: fn(f64, f64) -> f64, pick: fn(&(f64, f64)) -> f64, from: f64| points.iter().map(pick).fold(from, f);
        let area = (
            fold(f64::min, |p| p.0, f64::MAX),
            fold(f64::min, |p| p.1, f64::MAX),
            fold(f64::max, |p| p.0, f64::MIN),
            fold(f64::max, |p| p.1, f64::MIN),
        );
        self.shade(area, color, |px, py| alpha * coverage(points, px, py));
    }

    /// 여러 줄이 될 수 있는 글을 `alpha`만큼 진하게 쓰고 차지한 높이를 돌려준다.
    fn text(
        &mut self,
        text: &str,
        (x, y, w): (f64, f64, f64),
        (size, weight): (f64, i32),
        (color, alpha): (Rgb, f64),
        flags: u32,
    ) -> f64 {
        unsafe {
            let font = *self.fonts.entry((size.round() as i32, weight)).or_insert_with_key(|key| {
                CreateFontW(
                    -key.0,
                    0,
                    0,
                    0,
                    key.1,
                    0,
                    0,
                    0,
                    DEFAULT_CHARSET as u32,
                    OUT_DEFAULT_PRECIS as u32,
                    CLIP_DEFAULT_PRECIS as u32,
                    // 움직이는 글자에 색 번짐이 생기지 않게 한다.
                    ANTIALIASED_QUALITY as u32,
                    0,
                    wide(i18n::font().face).as_ptr(),
                )
            });
            let old = SelectObject(self.dc, font);
            let [r, g, b] = color.map(|v| v.round() as u32);
            SetTextColor(self.dc, b << 16 | g << 8 | r);
            let edge = |v: f64| v.round() as i32;
            let mut rect = RECT { left: edge(x), top: edge(y), right: edge(x + w), bottom: edge(y) + self.height };
            let mut chars: Vec<u16> = text.encode_utf16().collect();
            let flags = flags | DT_WORDBREAK | DT_NOPREFIX;
            let mut area = rect;
            let count = chars.len() as i32;
            let height = DrawTextW(self.dc, chars.as_mut_ptr(), count, &mut area, flags | DT_CALCRECT);
            // GDI 글자는 반투명하게 쓸 수 없어, 쓰기 전 배경을 남겨 두었다가 다시 섞는다.
            let width = self.width as usize;
            let from = (rect.top.clamp(0, self.height) as usize) * width;
            let to = ((rect.top + height).clamp(0, self.height) as usize) * width;
            let under = if alpha < 1.0 { self.buffer()[from..to].to_vec() } else { vec![] };
            if alpha > 0.0 {
                DrawTextW(self.dc, chars.as_mut_ptr(), count, &mut rect, flags);
            }
            SelectObject(self.dc, old);
            // 다음 도형을 메모리에 직접 그리기 전에 글자를 모두 내보낸다.
            GdiFlush();
            let amount = (alpha.clamp(0.0, 1.0) * 256.0) as u32;
            for (pixel, under) in self.buffer()[from..to].iter_mut().zip(under) {
                *pixel = blend(under, *pixel, amount);
            }
            height as f64
        }
    }
}

impl Drop for Canvas {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            DeleteObject(self.bitmap);
            for font in self.fonts.values() {
                DeleteObject(*font);
            }
            DeleteDC(self.dc);
        }
    }
}

fn pack(color: Rgb) -> u32 {
    let [r, g, b] = color.map(|v| v.round().clamp(0.0, 255.0) as u32);
    r << 16 | g << 8 | b
}

/// `amount`는 0~256
fn blend(under: u32, over: u32, amount: u32) -> u32 {
    let keep = 256 - amount;
    let red_blue = ((under & 0xff00ff) * keep + (over & 0xff00ff) * amount) >> 8 & 0xff00ff;
    let green = ((under & 0xff00) * keep + (over & 0xff00) * amount) >> 8 & 0xff00;
    red_blue | green
}

/// 점을 4×4로 나눠 다각형 안에 든 비율
fn coverage(points: &[(f64, f64)], px: f64, py: f64) -> f64 {
    let mut hits = 0;
    for sub in 0..16 {
        let x = px - 0.375 + (sub % 4) as f64 * 0.25;
        let y = py - 0.375 + (sub / 4) as f64 * 0.25;
        let mut inside = false;
        let mut before = points[points.len() - 1];
        for &point in points {
            if (point.1 > y) != (before.1 > y)
                && x < (before.0 - point.0) * (y - point.1) / (before.1 - point.1) + point.0
            {
                inside = !inside;
            }
            before = point;
        }
        hits += inside as u32;
    }
    hits as f64 / 16.0
}

/// 조각으로 채우는 배경. 조각 크기를 6의 배수로 잡아 위아래와 양옆이 정확히 맞물린다.
struct Mosaic {
    /// 조각을 6칸으로 나눈 한 칸(px)
    cell: i32,
    columns: i32,
    rows: i32,
    /// 채우는 순서대로 적은 칸 번호
    order: Vec<i32>,
    /// 조각이 덮는 정도(0~256)
    stamp: Vec<u32>,
    /// 채운 순서대로 적은, 떨어지기 시작하는 시각
    dropped: Vec<f64>,
}

impl Mosaic {
    fn new(width: i32, height: i32) -> Mosaic {
        let cell = (width as f64 / 24.0 / 6.0).round().max(6.0) as i32;
        let columns = width / (cell * 6) + 1;
        let rows = height / (cell * 4) + 3;
        let depth = |i: i32| (i / columns) as f64 - noise(i as f64) * 2.6;
        let mut order: Vec<i32> = (0..columns * rows).collect();
        order.sort_by(|a, b| depth(*b).total_cmp(&depth(*a)));
        let shape = PIECE.map(|(x, y)| (x * cell as f64, y * cell as f64));
        let stamp = (0..cell * 7 * cell * 6)
            .map(|i| {
                let (x, y) = (i % (cell * 6), i / (cell * 6));
                (coverage(&shape, x as f64 + 0.5, y as f64 + 0.5) * 256.0) as u32
            })
            .collect();
        Mosaic { cell, columns, rows, order, stamp, dropped: vec![] }
    }

    fn put(&self, canvas: &mut Canvas, x: i32, y: i32, color: Rgb) {
        let (w, h) = (self.cell * 6, self.cell * 7);
        let (width, height) = (canvas.width, canvas.height);
        let (from, to) = (x.max(0), (x + w).min(width));
        if from >= to {
            return;
        }
        let color = pack(color);
        let buffer = canvas.buffer();
        for line in y.max(0)..(y + h).min(height) {
            let mask = ((line - y) * w + from - x) as usize;
            let at = (line * width + from) as usize;
            let count = (to - from) as usize;
            for (pixel, amount) in buffer[at..at + count].iter_mut().zip(&self.stamp[mask..mask + count]) {
                match amount {
                    0 => {}
                    256 => *pixel = color,
                    _ => *pixel = blend(*pixel, color, *amount),
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn draw(
        &mut self,
        canvas: &mut Canvas,
        now: f64,
        progress: f64,
        accent: Rgb,
        full: Option<f64>,
        leaving: f64,
        quiet: (f64, f64),
    ) {
        let target = (self.order.len() as f64 * progress.clamp(0.0, 1.0)) as usize;
        self.dropped.truncate(target);
        // 진행률이 한꺼번에 늘어나도 조각은 차례로 떨어지되, 늦어도 1.2초 안에는 모두 떨어지기 시작한다.
        let mut next = self.dropped.last().copied().unwrap_or(0.0).max(now);
        let gap = ((now + 1200.0 - next) / (target - self.dropped.len()).max(1) as f64).clamp(0.0, 28.0);
        while self.dropped.len() < target {
            next += gap;
            self.dropped.push(next);
        }

        let (w, pitch) = (self.cell * 6, self.cell * 4);
        let (width, height) = (canvas.width as f64, canvas.height as f64);
        // 0%에 머무는 동안에도 멈춘 것처럼 보이지 않게 흐린 조각이 뒤에서 떨어진다.
        for i in 0..18 {
            let seed = i as f64;
            let turn = now / (5200.0 + noise(seed) * 5200.0) + noise(seed + 40.0);
            let t = turn.fract();
            let column = (noise(seed + turn.floor() * 7.0) * self.columns as f64) as i32;
            let y = t * (height + w as f64 * 2.0) - w as f64 * 1.5;
            let light =
                (0.1 + noise(seed + 80.0) * 0.16) * (1.0 - t * 0.7) * (1.0 - leaving) * phase(now, 300.0, 1500.0);
            self.put(canvas, column * w, y as i32, mix(BG, accent, light));
        }

        // 쌓인 조각 위를 대각선으로 지나가는 빛
        let sweep = (now / 5200.0).fract() * (self.columns + self.rows + 16) as f64 - 8.0;
        for i in 0..self.dropped.len() {
            let age = now - self.dropped[i];
            if age < 0.0 {
                break;
            }
            let cell = self.order[i];
            let (column, row) = (cell % self.columns, cell / self.columns);
            let seed = cell as f64;
            let fall = (age / FALL).min(1.0);
            let home = height - ((self.rows - row) * pitch) as f64;
            let mut y = home - (1.0 - ease(fall)) * (home + w as f64 * 2.0);
            if leaving > 0.0 {
                let t = (leaving * 1.5 - noise(seed) * 0.5).max(0.0);
                y += t * t * (height + w as f64 * 3.0);
            }
            let distance = ((column + self.rows - row) as f64 - sweep).abs();
            let shine = (1.0 - distance / 3.0).max(0.0) * 0.22;
            let glow = if fall < 1.0 { 1.0 } else { (1.0 - (age - FALL) / GLOW).max(0.0) };
            // 다 채우면 가운데 아래에서 빛이 둥글게 퍼져 나간다.
            let wave = full.map_or(0.0, |since| {
                let x = (column as f64 + 0.5) * w as f64 - width / 2.0;
                let reach = (now - since) / 1500.0 * width.hypot(height) * 0.8;
                (1.0 - (x.hypot(height - home) - reach).abs() / (w as f64 * 2.5)).max(0.0) * 0.6
            });
            // 글자가 잘 읽히도록 자리를 잡은 조각과 글자 뒤의 조각은 어둡게 가라앉힌다.
            let middle = (column * w + w / 2) as f64;
            let light = if middle > quiet.0 && middle < quiet.1 { 0.35 } else { 1.0 };
            let strength = (0.13 + noise(seed + 9.0) * 0.12 + shine + (glow * 0.7 + wave) * light).min(1.0);
            self.put(canvas, column * w, y.round() as i32, mix(BG, accent, strength));
        }
    }
}

/// 바뀔 때 이전 글이 사라지고 새 글이 올라오는 글자
#[derive(Default)]
struct Swap {
    text: String,
    old: String,
    since: f64,
}

impl Swap {
    fn set(&mut self, text: &str, now: f64) {
        if self.text != text {
            self.old = std::mem::replace(&mut self.text, text.to_string());
            self.since = now.max(INTRO);
        }
    }

    /// 지금 보일 글, 진하기, 아래로 내려간 거리
    fn now(&self, now: f64) -> (&str, f64, f64) {
        let leaving = phase(now, self.since, 160.0);
        if leaving < 1.0 && !self.old.is_empty() {
            return (&self.old, 1.0 - leaving, -8.0 * leaving);
        }
        let t = ease(phase(now, self.since + 160.0, 380.0));
        (&self.text, t, 14.0 * (1.0 - t))
    }
}

pub struct Stage {
    canvas: Canvas,
    layout: Layout,
    mosaic: Mosaic,
    /// 화면에 보이는 진행률. 실제 값을 부드럽게 따라간다.
    shown: f64,
    last: f64,
    title: Swap,
    lead: Swap,
    tasks: Vec<(Status, f64)>,
    error: Option<f64>,
    /// 오류일 때 붉어진 정도
    alarm: f64,
    full: Option<f64>,
    leaving: Option<f64>,
}

impl Stage {
    pub fn new(width: i32, height: i32) -> Stage {
        Stage {
            canvas: Canvas::new(width, height),
            layout: layout(width, height),
            mosaic: Mosaic::new(width, height),
            shown: 0.0,
            last: 0.0,
            title: Swap::default(),
            lead: Swap::default(),
            tasks: vec![],
            error: None,
            alarm: 0.0,
            full: None,
            leaving: None,
        }
    }

    pub fn dc(&self) -> HDC {
        self.canvas.dc
    }

    pub fn fits(&self, width: i32, height: i32) -> bool {
        self.canvas.width == width && self.canvas.height == height
    }

    fn follow(&mut self, view: &View, now: f64) {
        let step = (now - self.last).clamp(0.0, 500.0);
        self.last = now;
        self.shown += (view.progress - self.shown) * (1.0 - (-step / 350.0).exp());
        if (view.progress - self.shown).abs() < 0.002 {
            self.shown = view.progress;
        }
        self.title.set(&view.title, now);
        self.lead.set(&view.lead, now);
        self.tasks.resize(view.tasks.len(), (Status::Waiting, now));
        for (seen, (_, status)) in self.tasks.iter_mut().zip(&view.tasks) {
            if seen.0 != *status {
                *seen = (*status, now);
            }
        }
        self.error = view.error.as_ref().map(|_| self.error.unwrap_or(now));
        let alarm = if view.error.is_some() { 1.0 } else { 0.0 };
        self.alarm += (alarm - self.alarm) * (1.0 - (-step / 250.0).exp());
        self.full = (self.shown >= 1.0).then(|| self.full.unwrap_or(now + FALL));
        self.leaving = view.leaving.then(|| self.leaving.unwrap_or(now));
    }

    pub fn render(&mut self, view: &View, focus: usize, now: f64) {
        self.follow(view, now);
        let leaving = self.leaving.map_or(0.0, |since| phase(now, since, LEAVE));
        let accent = mix(ACCENT, DANGER, self.alarm);
        self.canvas.buffer().fill(pack(BG));
        let left = (self.layout.left - 16.0) * self.layout.unit;
        let quiet = (left, left + (WIDTH + 32.0) * self.layout.unit);
        self.mosaic.draw(&mut self.canvas, now, self.shown, accent, self.full, leaving, quiet);
        self.logo(now, leaving);
        if now >= INTRO {
            self.content(view, focus, now, accent, 1.0 - ease((leaving * 2.5).min(1.0)));
        }
    }

    /// 기둥이 솟고 조각이 떨어져 로고가 완성되면 왼쪽 위로 옮겨 간다.
    fn logo(&mut self, now: f64, leaving: f64) {
        let u = self.layout.unit;
        let (width, height) = (self.canvas.width as f64, self.canvas.height as f64);
        let moved = phase(now, INTRO - 250.0, 600.0);
        let moved = if moved < 0.5 { 4.0 * moved.powi(3) } else { 1.0 - (2.0 - 2.0 * moved).powi(3) / 2.0 };
        let lerp = |from: f64, to: f64| from + (to - from) * moved;
        let side = lerp(176.0, 30.0) * u;
        let x = lerp(width / 2.0 - 88.0 * u, self.layout.left * u);
        let y = lerp(height / 2.0 - 88.0 * u, (self.layout.top - 62.0) * u);
        let s = side / 16.0;
        let alpha = 1.0 - ease((leaving * 2.5).min(1.0));

        let grown = ease(phase(now, 80.0, 480.0));
        let post = POST.map(|(px, py)| (px, 14.0 - (14.0 - py) * grown));
        if grown > 0.0 {
            self.canvas.polygon(&post.map(|(px, py)| (x + px * s, y + py * s)), INK, alpha);
            self.canvas.polygon(&post.map(|(px, py)| (x + (16.0 - px) * s, y + py * s)), INK, alpha);
        }
        let drop = phase(now, 420.0, 460.0);
        if drop > 0.0 {
            let lift = (1.0 - spring(drop)) * 14.0;
            let flash = 1.0 - phase(now, 780.0, 500.0);
            let piece = PIECE.map(|(px, py)| (x + (px + 5.0) * s, y + (py + 6.0 - lift) * s));
            self.canvas.polygon(&piece, mix(ACCENT, ACCENT_INK, flash), alpha * (drop * 3.0).min(1.0));
        }
        // 조각이 맞물리는 순간 고리가 퍼진다.
        let ripple = phase(now, 760.0, 620.0);
        if ripple > 0.0 && ripple < 1.0 {
            let radius = (70.0 + 120.0 * ease(ripple)) * u;
            let color = mix(BG, ACCENT, (1.0 - ripple) * 0.8);
            self.canvas.ring(width / 2.0, height / 2.0, radius, 3.0 * u, color, None);
        }
        if moved >= 1.0 {
            let t = ease(phase(now, INTRO + 350.0, 400.0)) * alpha;
            let place = (x + side + 10.0 * u, y + 3.0 * u, 300.0 * u);
            self.canvas.text("MosinTools", place, (16.0 * u, 700), (INK, t), DT_LEFT);
        }
    }

    fn content(&mut self, view: &View, focus: usize, now: f64, accent: Rgb, alpha: f64) {
        let u = self.layout.unit;
        let c = &mut self.canvas;
        let faded = |color: Rgb, t: f64| mix(BG, color, t * alpha);
        // 차례로 나타난다: 나타난 정도와 아래로 내려간 거리
        let enter = |order: f64| {
            let t = ease(phase(now, INTRO + order * 70.0, 420.0));
            (t, (1.0 - t) * 18.0 * u)
        };
        // 오류가 나면 짧게 흔들어 알린다.
        let shake = self.error.map_or(0.0, |since| {
            let t = phase(now, since, 480.0);
            (t * 30.0).sin() * (1.0 - t) * 12.0 * u
        });
        let x = self.layout.left * u + shake;
        let mut y = self.layout.top * u;
        let width = WIDTH * u;

        let (t, dy) = enter(0.0);
        let percent = format!("{}%", (self.shown * 100.0).floor() as u32);
        c.text(&percent, (x, y + dy, width), (72.0 * u, 700), (INK, t * alpha), DT_LEFT);
        y += 108.0 * u;
        let (t, dy) = enter(1.0);
        let (title, shade, shift) = self.title.now(now);
        y +=
            c.text(title, (x, y + dy + shift * u, width), (28.0 * u, 700), (INK, t * shade * alpha), DT_LEFT) + 8.0 * u;
        let (t, dy) = enter(2.0);
        let (lead, shade, shift) = self.lead.now(now);
        y += c.text(lead, (x, y + dy + shift * u, width), (16.0 * u, 400), (INK_2, t * shade * alpha), DT_LEFT)
            + 24.0 * u;

        // 막대는 왼쪽에서 펼쳐지고, 채운 부분 위로 빛이 계속 지나간다.
        let (t, _) = enter(3.0);
        let bar = 8.0 * u;
        let filled = width * self.shown * t;
        c.rect(x, y, width * t, bar, TRACK, alpha);
        c.rect(x, y, filled, bar, accent, alpha);
        let glint = (now / 1900.0).fract() * (filled + 160.0 * u) - 80.0 * u;
        let lit = faded(ACCENT_INK, 1.0);
        if self.error.is_none() {
            c.shade((x, y, x + filled, y + bar), lit, |px, _| {
                (1.0 - (px - x - glint).abs() / (80.0 * u)) * 0.8 * alpha
            });
            // 앞쪽 끝이 천천히 깜박인다.
            let pulse = 0.5 + 0.5 * (now / 420.0).sin();
            c.rect(x + filled - 3.0 * u, y, (3.0 * u).min(filled), bar, INK, pulse * alpha);
        }
        y += 32.0 * u;

        for (i, ((name, status), (_, since))) in view.tasks.iter().zip(&self.tasks).enumerate() {
            let (t, dy) = enter(4.0 + i as f64);
            let since = since.max(INTRO + 300.0);
            let (label, color) = match status {
                Status::Waiting => (i18n::t("대기"), INK_3),
                Status::Running => (i18n::t("진행 중"), ACCENT_INK),
                Status::Done => (i18n::t("완료"), INK_2),
                Status::Failed => (i18n::t("실패"), DANGER_INK),
            };
            let changed = ease(phase(now, since, 300.0));
            let top = y + dy;
            let (cx, cy) = (x + 9.0 * u, top + 12.0 * u);
            let pop = spring(phase(now, since, 320.0)).max(0.0);
            match status {
                Status::Waiting => c.ring(cx, cy, 7.0 * u, 1.5 * u, faded(TRACK, t), None),
                Status::Running => {
                    c.ring(cx, cy, 7.0 * u, 2.0 * u, faded(TRACK, t), None);
                    c.ring(cx, cy, 7.0 * u, 2.5 * u, faded(ACCENT_INK, t * changed), Some(now / 170.0));
                }
                Status::Done => {
                    // 끝난 순간 고리가 한 번 퍼지고 체크가 그어진다.
                    let burst = phase(now, since, 600.0);
                    if burst < 1.0 {
                        c.ring(cx, cy, (9.0 + 14.0 * ease(burst)) * u, 2.0 * u, faded(ACCENT, 1.0 - burst), None);
                    }
                    c.disc(cx, cy, 9.0 * u * pop, ACCENT, t * alpha);
                    let points = CHECK.map(|(px, py)| (cx + px * u, cy + py * u));
                    let drawn = phase(now, since + 180.0, 260.0) * 3.0;
                    let toward = |a: (f64, f64), b: (f64, f64), t: f64| (a.0 + (b.0 - a.0) * t, a.1 + (b.1 - a.1) * t);
                    if drawn > 0.0 {
                        c.line(points[0], toward(points[0], points[1], drawn.min(1.0)), 2.0 * u, faded(INK, 1.0));
                    }
                    if drawn > 1.0 {
                        let end = toward(points[1], points[2], (drawn - 1.0) / 2.0);
                        c.line(points[1], end, 2.0 * u, faded(INK, 1.0));
                    }
                }
                Status::Failed => {
                    c.disc(cx, cy, 9.0 * u * pop, DANGER, t * alpha);
                    let arm = 3.2 * u * changed;
                    c.line((cx - arm, cy - arm), (cx + arm, cy + arm), 2.0 * u, faded(INK, 1.0));
                    c.line((cx - arm, cy + arm), (cx + arm, cy - arm), 2.0 * u, faded(INK, 1.0));
                }
            }
            let ink = if *status == Status::Waiting { INK_3 } else { mix(INK_3, INK, changed) };
            c.text(name, (x + 32.0 * u, top, 368.0 * u), (16.0 * u, 700), (ink, t * alpha), DT_LEFT);
            let place = (x + 400.0 * u, top, width - 400.0 * u);
            c.text(label, place, (15.0 * u, 400), (mix(INK_3, color, changed), t * alpha), DT_RIGHT);
            y += 34.0 * u;
        }

        let (Some(error), Some(since)) = (&view.error, self.error) else { return };
        let t = ease(phase(now, since + 120.0, 360.0));
        c.text(error, (x, y + 6.0 * u, width), (15.0 * u, 400), (DANGER_INK, t * alpha), DT_LEFT);
        for (i, (label, _)) in view.buttons.iter().enumerate() {
            let t = ease(phase(now, since + 240.0 + i as f64 * 80.0, 360.0));
            let (bx, by, bw, bh) = button_rect(&self.layout, i);
            let (bx, by, bw, bh) = (bx * u, by * u + (1.0 - t) * 16.0 * u, bw * u, bh * u);
            let selected = focus % view.buttons.len() == i;
            c.rect(bx, by, bw, bh, if selected { INK } else { TRACK }, t * alpha);
            let ink = if selected { BG } else { INK };
            c.text(label, (bx, by + 11.0 * u, bw), (15.0 * u, 700), (ink, t * alpha), DT_CENTER);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ui::Action;

    fn view(progress: f64, statuses: [Status; 3]) -> View {
        let names = ["디스크 포맷", "Windows 설치", "부팅 설정"];
        View {
            title: i18n::tf("{} 설치 중", "Windows 11 Pro"),
            lead: i18n::t("끝날 때까지 전원을 끄지 마세요.").into(),
            progress,
            tasks: names.into_iter().map(i18n::t).zip(statuses).collect(),
            error: None,
            buttons: vec![],
            leaving: false,
        }
    }

    /// 실제처럼 `from`부터 `to`까지 30fps로 그린다.
    fn play(stage: &mut Stage, view: &View, from: f64, to: f64) {
        let mut now = from;
        while now <= to {
            stage.render(view, 0, now);
            now += 33.0;
        }
    }

    #[test]
    fn pieces_fit_without_gaps() {
        for (width, height) in [(1024, 768), (1920, 1080), (1366, 768)] {
            let mut canvas = Canvas::new(width, height);
            let mut mosaic = Mosaic::new(width, height);
            mosaic.draw(&mut canvas, 0.0, 1.0, ACCENT, None, 0.0, (0.0, 0.0));
            mosaic.draw(&mut canvas, 60_000.0, 1.0, ACCENT, None, 0.0, (0.0, 0.0));
            assert!(canvas.buffer().iter().all(|pixel| pixel & 0xff > 0), "{width}x{height}에 빈틈이 있습니다.");
        }
    }

    #[test]
    fn retry_takes_pieces_back() {
        let mut stage = Stage::new(1024, 768);
        play(&mut stage, &view(0.5, [Status::Done, Status::Running, Status::Waiting]), 0.0, 6000.0);
        let before = stage.mosaic.dropped.len();
        play(&mut stage, &view(0.05, [Status::Done, Status::Running, Status::Waiting]), 6000.0, 12_000.0);
        assert!(stage.mosaic.dropped.len() < before / 2);
        assert_eq!(stage.shown, 0.05);
    }

    /// 화면을 눈으로 확인할 때: `cargo test -p mosin-pe -- --ignored frames`
    /// 환경 변수 MOSIN_FRAMES에 적은 폴더에 BMP로 저장한다. 다른 언어로 보려면 테스트 실행 파일 옆에 언어 파일을 둔다.
    #[test]
    #[ignore]
    fn frames() {
        use Status::*;
        let folder = std::env::var("MOSIN_FRAMES").expect("MOSIN_FRAMES에 저장할 폴더를 적어 주세요.");
        i18n::load();
        let (width, height) = (1920, 1080);
        let mut stage = Stage::new(width, height);
        let save = |stage: &mut Stage, name: &str| {
            let size = (width * height * 4) as u32;
            let mut file = b"BM".to_vec();
            for value in [size + 54, 0, 54, 40, width as u32, (-height) as u32, 0x20_0001, 0, size, 0, 0, 0, 0] {
                file.extend(value.to_le_bytes());
            }
            file.extend(stage.canvas.buffer().iter().flat_map(|pixel| pixel.to_le_bytes()));
            std::fs::write(format!(r"{folder}\{name}.bmp"), file).unwrap();
        };
        let idle = view(0.0, [Waiting; 3]);
        for (i, at) in [300.0, 620.0, 900.0, 1250.0, 1500.0, 2600.0].into_iter().enumerate() {
            let from = stage.last;
            play(&mut stage, &idle, from, at);
            save(&mut stage, &format!("{i}-intro"));
        }
        let mut now = 2600.0;
        let mut next = |stage: &mut Stage, view: &View, length: f64, name: &str| {
            play(stage, view, now, now + length);
            now += length;
            save(stage, name);
        };
        let running = [Done, Running, Waiting];
        next(&mut stage, &view(0.05, running), 260.0, "6-done");
        next(&mut stage, &view(0.42, running), 1500.0, "7-falling");
        next(&mut stage, &view(0.42, running), 4000.0, "8-settled");
        let mut failed = view(0.42, [Done, Failed, Waiting]);
        failed.error = Some("Windows 이미지를 적용하지 못했습니다. (DISM 오류 112)".into());
        failed.buttons = vec![(i18n::t("다시 시도"), Action::Retry), (i18n::t("다시 시작"), Action::Reboot)];
        next(&mut stage, &failed, 1400.0, "9-error");
        let mut over = view(1.0, [Done; 3]);
        over.title = i18n::t("새 Windows로 다시 시작합니다").into();
        next(&mut stage, &over, 4600.0, "a-full");
        over.leaving = true;
        next(&mut stage, &over, 700.0, "b-leaving");

        let start = std::time::Instant::now();
        play(&mut stage, &view(1.0, [Done; 3]), 20_000.0, 21_000.0);
        println!("한 장에 {:.1}ms", start.elapsed().as_secs_f64() * 1000.0 / 31.0);
    }
}
