//! WinPE 전체 화면 창과 입력. 그림은 scene.rs가 맡는다.

use crate::disk::wide;
use crate::scene::{button_rect, layout, Stage};
use std::cell::RefCell;
use std::ptr::{null, null_mut};
use std::sync::mpsc::Sender;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;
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
    /// 다시 시작하기 직전에 화면을 걷는다.
    pub leaving: bool,
}

static VIEW: Mutex<Option<View>> = Mutex::new(None);
static ACTIONS: OnceLock<Mutex<Sender<Action>>> = OnceLock::new();
static FOCUS: Mutex<usize> = Mutex::new(0);

pub fn update(change: impl FnOnce(&mut View)) {
    if let Some(view) = VIEW.lock().unwrap().as_mut() {
        change(view);
    }
}

/// 화면을 처음 그린 때부터 움직임의 시각을 잰다.
struct Player {
    stage: Stage,
    start: Instant,
    period: u32,
}

thread_local! {
    static PLAYER: RefCell<Option<Player>> = const { RefCell::new(None) };
}

/// 가장 부드러울 때 33ms마다 그린다.
const FRAME: u32 = 33;

/// 기본 디스플레이 드라이버처럼 느린 PC에서는 그리는 간격을 늘려 설치 속도를 지킨다.
fn pace(cost: f64) -> u32 {
    (cost * 5.0).clamp(FRAME as f64, 250.0) as u32
}

unsafe fn paint(hwnd: HWND) {
    let mut ps: PAINTSTRUCT = std::mem::zeroed();
    let screen = BeginPaint(hwnd, &mut ps);
    let mut rect: RECT = std::mem::zeroed();
    GetClientRect(hwnd, &mut rect);
    let view = VIEW.lock().unwrap().clone();
    PLAYER.with_borrow_mut(|slot| {
        let player = slot.get_or_insert_with(|| Player {
            stage: Stage::new(rect.right, rect.bottom),
            start: Instant::now(),
            period: FRAME,
        });
        if !player.stage.fits(rect.right, rect.bottom) {
            player.stage = Stage::new(rect.right, rect.bottom);
        }
        let Some(view) = view else { return };
        let begun = Instant::now();
        player.stage.render(&view, *FOCUS.lock().unwrap(), player.start.elapsed().as_secs_f64() * 1000.0);
        BitBlt(screen, 0, 0, rect.right, rect.bottom, player.stage.dc(), 0, 0, SRCCOPY);
        GdiFlush();
        let period = pace(begun.elapsed().as_secs_f64() * 1000.0);
        if period.abs_diff(player.period) > 10 {
            player.period = period;
            SetTimer(hwnd, 1, period, None);
        }
    });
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
            let area = layout(rect.right, rect.bottom);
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
        SetTimer(hwnd, 1, FRAME, None);
        let mut message: MSG = std::mem::zeroed();
        while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::pace;

    #[test]
    fn slows_down_when_painting_is_slow() {
        assert_eq!(pace(3.0), 33);
        assert_eq!(pace(20.0), 100);
        assert_eq!(pace(900.0), 250);
    }
}
