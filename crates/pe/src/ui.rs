//! WinPE 전체 화면. WinPE에는 브라우저가 없어 GDI로 직접 그린다.

use crate::disk::wide;
use std::ptr::{null, null_mut};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{VK_RETURN, VK_TAB};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

#[derive(Clone, Copy, PartialEq)]
pub enum Status {
    Waiting,
    Running,
    Done,
    Failed,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Action {
    Retry,
    Reboot,
}

#[derive(Clone)]
pub struct View {
    pub title: String,
    pub lead: String,
    pub progress: f64,
    pub tasks: Vec<(&'static str, Status)>,
    pub error: Option<String>,
    pub buttons: Vec<(&'static str, Action)>,
}

static VIEW: Mutex<Option<View>> = Mutex::new(None);
static ACTIONS: OnceLock<Mutex<Sender<Action>>> = OnceLock::new();
static FOCUS: Mutex<usize> = Mutex::new(0);

pub fn update(change: impl FnOnce(&mut View)) {
    if let Some(view) = VIEW.lock().unwrap().as_mut() {
        change(view);
    }
}

const fn rgb(hex: u32) -> u32 {
    ((hex & 0xff) << 16) | (hex & 0xff00) | (hex >> 16)
}

/* styles/tokens.css의 WinPE 색과 같은 값 */
const BG: u32 = rgb(0x000000);
const INK: u32 = rgb(0xf1f1f3);
const INK_2: u32 = rgb(0xb0b0b8);
const INK_3: u32 = rgb(0x92929c);
const TRACK: u32 = rgb(0x242427);
const ACCENT: u32 = rgb(0x7a4be0);
const ACCENT_INK: u32 = rgb(0xbca2f7);
const DANGER_INK: u32 = rgb(0xf58a8d);

struct Canvas {
    dc: HDC,
    unit: f64,
}

impl Canvas {
    fn px(&self, v: f64) -> i32 {
        (v * self.unit).round() as i32
    }

    unsafe fn fill(&self, x: f64, y: f64, w: f64, h: f64, color: u32) {
        let rect = RECT { left: self.px(x), top: self.px(y), right: self.px(x + w), bottom: self.px(y + h) };
        let brush = CreateSolidBrush(color);
        FillRect(self.dc, &rect, brush);
        DeleteObject(brush);
    }

    /// 여러 줄이 될 수 있는 글을 쓰고 차지한 높이를 돌려준다.
    #[allow(clippy::too_many_arguments)]
    unsafe fn text(&self, text: &str, x: f64, y: f64, w: f64, size: f64, weight: i32, color: u32, flags: u32) -> f64 {
        let font = CreateFontW(
            -self.px(size),
            0,
            0,
            0,
            weight,
            0,
            0,
            0,
            DEFAULT_CHARSET as u32,
            OUT_DEFAULT_PRECIS as u32,
            CLIP_DEFAULT_PRECIS as u32,
            CLEARTYPE_QUALITY as u32,
            0,
            wide("Malgun Gothic").as_ptr(),
        );
        let old = SelectObject(self.dc, font);
        SetTextColor(self.dc, color);
        SetBkMode(self.dc, TRANSPARENT as i32);
        let mut rect = RECT { left: self.px(x), top: self.px(y), right: self.px(x + w), bottom: self.px(y + 400.0) };
        let mut chars: Vec<u16> = text.encode_utf16().collect();
        let height =
            DrawTextW(self.dc, chars.as_mut_ptr(), chars.len() as i32, &mut rect, flags | DT_WORDBREAK | DT_NOPREFIX);
        SelectObject(self.dc, old);
        DeleteObject(font);
        height as f64 / self.unit
    }
}

/// 화면 크기와 상관없이 가로 640 기준으로 가운데에 배치한다.
const WIDTH: f64 = 640.0;

struct Layout {
    unit: f64,
    left: f64,
    top: f64,
}

fn layout(rect: &RECT) -> Layout {
    let (w, h) = ((rect.right - rect.left) as f64, (rect.bottom - rect.top) as f64);
    let unit = (h / 768.0).min(w / 760.0).max(0.5);
    Layout { unit, left: (w / unit - WIDTH) / 2.0, top: (h / unit - 520.0) / 2.0 }
}

fn button_rect(l: &Layout, i: usize) -> (f64, f64, f64, f64) {
    (l.left + i as f64 * 208.0, l.top + 470.0, 196.0, 44.0)
}

unsafe fn paint(hwnd: HWND) {
    let mut ps: PAINTSTRUCT = std::mem::zeroed();
    let screen = BeginPaint(hwnd, &mut ps);
    let mut rect: RECT = std::mem::zeroed();
    GetClientRect(hwnd, &mut rect);
    let dc = CreateCompatibleDC(screen);
    let bitmap = CreateCompatibleBitmap(screen, rect.right, rect.bottom);
    let old = SelectObject(dc, bitmap);

    let l = layout(&rect);
    let c = Canvas { dc, unit: l.unit };
    let black = CreateSolidBrush(BG);
    FillRect(dc, &rect, black);
    DeleteObject(black);

    if let Some(v) = VIEW.lock().unwrap().clone() {
        let (x, mut y) = (l.left, l.top);
        c.text(&format!("{}%", (v.progress * 100.0).floor() as u32), x, y, WIDTH, 72.0, 700, INK, DT_LEFT);
        y += 108.0;
        y += c.text(&v.title, x, y, WIDTH, 28.0, 700, INK, DT_LEFT) + 8.0;
        y += c.text(&v.lead, x, y, WIDTH, 16.0, 400, INK_2, DT_LEFT) + 24.0;
        c.fill(x, y, WIDTH, 8.0, TRACK);
        c.fill(x, y, WIDTH * v.progress, 8.0, ACCENT);
        y += 32.0;
        for (name, status) in &v.tasks {
            let (label, color) = match status {
                Status::Waiting => ("대기", INK_3),
                Status::Running => ("진행 중", ACCENT_INK),
                Status::Done => ("완료", INK_2),
                Status::Failed => ("실패", DANGER_INK),
            };
            let ink = if *status == Status::Waiting { INK_3 } else { INK };
            c.text(name, x, y, 400.0, 16.0, 700, ink, DT_LEFT);
            c.text(label, x + 400.0, y, WIDTH - 400.0, 15.0, 400, color, DT_RIGHT);
            y += 34.0;
        }
        if let Some(error) = &v.error {
            c.text(error, x, y + 6.0, WIDTH, 15.0, 400, DANGER_INK, DT_LEFT);
        }
        let focus = *FOCUS.lock().unwrap();
        for (i, (label, _)) in v.buttons.iter().enumerate() {
            let (bx, by, bw, bh) = button_rect(&l, i);
            let selected = focus % v.buttons.len() == i;
            c.fill(bx, by, bw, bh, if selected { INK } else { TRACK });
            c.text(label, bx, by + 11.0, bw, 15.0, 700, if selected { BG } else { INK }, DT_CENTER);
        }
    }

    BitBlt(screen, 0, 0, rect.right, rect.bottom, dc, 0, 0, SRCCOPY);
    SelectObject(dc, old);
    DeleteObject(bitmap);
    DeleteDC(dc);
    EndPaint(hwnd, &ps);
}

fn press(index: usize) {
    let action = {
        let mut guard = VIEW.lock().unwrap();
        let Some(view) = guard.as_mut() else { return };
        let Some((_, action)) = view.buttons.get(index).copied() else { return };
        view.buttons.clear();
        action
    };
    *FOCUS.lock().unwrap() = 0;
    let _ = ACTIONS.get().unwrap().lock().unwrap().send(action);
}

unsafe extern "system" fn procedure(hwnd: HWND, message: u32, w: WPARAM, l: LPARAM) -> LRESULT {
    match message {
        WM_PAINT => paint(hwnd),
        WM_ERASEBKGND => return 1,
        WM_TIMER => {
            InvalidateRect(hwnd, null(), 0);
        }
        // 설치 도중 실수로 닫지 못하게 한다.
        WM_CLOSE => {}
        WM_KEYDOWN => {
            let count = VIEW.lock().unwrap().as_ref().map_or(0, |v| v.buttons.len());
            if count > 0 && w as u16 == VK_TAB {
                let mut focus = FOCUS.lock().unwrap();
                *focus = (*focus + 1) % count;
            } else if count > 0 && w as u16 == VK_RETURN {
                let index = *FOCUS.lock().unwrap() % count;
                press(index);
            }
        }
        WM_LBUTTONUP => {
            let mut rect: RECT = std::mem::zeroed();
            GetClientRect(hwnd, &mut rect);
            let area = layout(&rect);
            let x = (l & 0xffff) as f64 / area.unit;
            let y = ((l >> 16) & 0xffff) as f64 / area.unit;
            let hit = (0..2).find(|i| {
                let (bx, by, bw, bh) = button_rect(&area, *i);
                x >= bx && x < bx + bw && y >= by && y < by + bh
            });
            if let Some(index) = hit {
                press(index);
            }
        }
        _ => return DefWindowProcW(hwnd, message, w, l),
    }
    0
}

pub fn run(initial: View, actions: Sender<Action>) {
    *VIEW.lock().unwrap() = Some(initial);
    let _ = ACTIONS.set(Mutex::new(actions));
    unsafe {
        // WinPE에 새로 넣은 글꼴은 등록되어 있지 않으므로 직접 불러온다.
        for font in ["malgun.ttf", "malgunbd.ttf"] {
            AddFontResourceW(wide(&format!(r"X:\Windows\Fonts\{font}")).as_ptr());
        }
        let instance = GetModuleHandleW(null());
        let class = wide("MosinSetup");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(procedure),
            hInstance: instance,
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            lpszClassName: class.as_ptr(),
            ..std::mem::zeroed()
        };
        RegisterClassW(&wc);
        let (w, h) = (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN));
        let hwnd = CreateWindowExW(
            0,
            class.as_ptr(),
            wide("MosinTools").as_ptr(),
            WS_POPUP | WS_VISIBLE,
            0,
            0,
            w,
            h,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        SetForegroundWindow(hwnd);
        SetTimer(hwnd, 1, 100, None);
        let mut message: MSG = std::mem::zeroed();
        while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}
