use serde::{Deserialize, Serialize};
use tauri::{Monitor, PhysicalPosition, PhysicalSize, Runtime, WebviewWindow};

use super::{
    current_monitor_layout, monitor_geometry, monitor_layout_id, persist_window_state,
    set_calendar_placement, sidebar_min_width, MonitorGeometry, WindowPlacement, WindowTracker,
    MIN_WINDOW_HEIGHT,
};

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub(super) enum WindowAnchor {
    TopLeft,
    TopCenter,
    TopRight,
    MiddleLeft,
    Center,
    MiddleRight,
    BottomLeft,
    BottomCenter,
    BottomRight,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DisplayOption {
    id: String,
    label: String,
    width: u32,
    height: u32,
    primary: bool,
    current: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct DisplayOptions {
    layout_id: String,
    displays: Vec<DisplayOption>,
}

fn window_error(error: tauri::Error) -> String {
    format!("ウィンドウの配置を変更できませんでした: {error}")
}

fn display_id(monitor: &Monitor) -> String {
    let position = monitor.position();
    let name = monitor.name().map_or("", String::as_str);
    format!("{name}:{}:{}", position.x, position.y)
}

fn display_number(monitor: &Monitor) -> Option<u32> {
    monitor
        .name()?
        .rsplit('\\')
        .next()?
        .strip_prefix("DISPLAY")?
        .parse()
        .ok()
}

#[tauri::command]
pub(super) fn get_window_displays(window: WebviewWindow) -> Result<DisplayOptions, String> {
    let mut monitors = window.available_monitors().map_err(window_error)?;
    let current = window
        .current_monitor()
        .map_err(window_error)?
        .as_ref()
        .map(display_id);
    let primary = window
        .primary_monitor()
        .map_err(window_error)?
        .as_ref()
        .map(display_id);
    let layout_id = monitor_layout_id(&monitors.iter().map(monitor_geometry).collect::<Vec<_>>());
    monitors.sort_by_key(|monitor| {
        (
            display_number(monitor),
            monitor.position().x,
            monitor.position().y,
        )
    });
    let displays = monitors
        .iter()
        .enumerate()
        .map(|(index, monitor)| {
            let id = display_id(monitor);
            DisplayOption {
                primary: primary.as_ref() == Some(&id),
                current: current.as_ref() == Some(&id),
                id,
                label: display_number(monitor).map_or_else(
                    || format!("画面 {}", index + 1),
                    |number| format!("ディスプレイ {number}"),
                ),
                width: monitor.size().width,
                height: monitor.size().height,
            }
        })
        .collect();
    Ok(DisplayOptions {
        layout_id,
        displays,
    })
}

fn rescale(value: u32, from: u32, to: u32) -> u32 {
    let from = u64::from(from.max(1));
    ((u64::from(value) * u64::from(to) + from / 2) / from).min(u64::from(u32::MAX)) as u32
}

pub(super) fn anchored_client_size(
    monitor: &MonitorGeometry,
    desired: PhysicalSize<u32>,
    frame: PhysicalSize<u32>,
    minimum: PhysicalSize<u32>,
) -> Option<PhysicalSize<u32>> {
    let width = monitor.work_width.checked_sub(frame.width)?;
    let height = monitor.work_height.checked_sub(frame.height)?;
    if width < minimum.width || height < minimum.height {
        return None;
    }
    Some(PhysicalSize::new(
        desired.width.clamp(minimum.width, width),
        desired.height.clamp(minimum.height, height),
    ))
}

pub(super) fn anchored_position(
    monitor: &MonitorGeometry,
    outer: PhysicalSize<u32>,
    anchor: WindowAnchor,
) -> PhysicalPosition<i32> {
    use WindowAnchor::*;
    let remaining_x = monitor.work_width.saturating_sub(outer.width);
    let remaining_y = monitor.work_height.saturating_sub(outer.height);
    let margin = rescale(8, 1000, monitor.scale_milli);
    let margin_x = margin.min(remaining_x / 2);
    let margin_y = margin.min(remaining_y / 2);
    let offset_x = match anchor {
        TopLeft | MiddleLeft | BottomLeft => margin_x,
        TopCenter | Center | BottomCenter => remaining_x / 2,
        TopRight | MiddleRight | BottomRight => remaining_x - margin_x,
    };
    let offset_y = match anchor {
        TopLeft | TopCenter | TopRight => margin_y,
        MiddleLeft | Center | MiddleRight => remaining_y / 2,
        BottomLeft | BottomCenter | BottomRight => remaining_y - margin_y,
    };
    PhysicalPosition::new(
        monitor.work_x + offset_x as i32,
        monitor.work_y + offset_y as i32,
    )
}

fn actual_placement<R: Runtime>(window: &WebviewWindow<R>) -> Result<WindowPlacement, String> {
    let position = window.outer_position().map_err(window_error)?;
    let size = window.inner_size().map_err(window_error)?;
    Ok(WindowPlacement {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
        maximized: window.is_maximized().map_err(window_error)?,
    })
}

fn move_to_anchor(
    window: &WebviewWindow,
    target: &MonitorGeometry,
    anchor: WindowAnchor,
    sidebar_collapsed: bool,
) -> Result<WindowPlacement, String> {
    if window.is_maximized().map_err(window_error)? {
        window.unmaximize().map_err(window_error)?;
    }
    let from = (window.scale_factor().map_err(window_error)? * 1000.0).round() as u32;
    let client = window.inner_size().map_err(window_error)?;
    let desired = PhysicalSize::new(
        rescale(client.width, from, target.scale_milli),
        rescale(client.height, from, target.scale_milli),
    );

    if window
        .current_monitor()
        .map_err(window_error)?
        .as_ref()
        .map(monitor_geometry)
        .as_ref()
        != Some(target)
    {
        window
            .set_position(PhysicalPosition::new(target.work_x, target.work_y))
            .map_err(window_error)?;
    }
    // Read the frame after moving to account for the destination's DPI and decorations.
    let outer = window.outer_size().map_err(window_error)?;
    let client = window.inner_size().map_err(window_error)?;
    let frame = PhysicalSize::new(
        outer.width.saturating_sub(client.width),
        outer.height.saturating_sub(client.height),
    );
    let minimum = PhysicalSize::new(sidebar_min_width(sidebar_collapsed), MIN_WINDOW_HEIGHT);
    let size = anchored_client_size(target, desired, frame, minimum)
        .ok_or("選んだディスプレイの表示領域がKoyomadoの最小サイズより小さいです。")?;
    if size != client {
        window.set_size(size).map_err(window_error)?;
    }
    let outer = window.outer_size().map_err(window_error)?;
    if outer.width > target.work_width || outer.height > target.work_height {
        return Err("選んだディスプレイの表示領域にウィンドウを収められませんでした。".into());
    }
    let position = anchored_position(target, outer, anchor);
    window.set_position(position).map_err(window_error)?;
    let placed = actual_placement(window)?;
    if placed.x != position.x || placed.y != position.y || placed.maximized {
        return Err("Windowsが指定したウィンドウ位置を適用できませんでした。".into());
    }
    Ok(placed)
}

#[tauri::command]
pub(super) fn place_calendar_window(
    window: WebviewWindow,
    tracker: tauri::State<WindowTracker>,
    layout_id: String,
    display_id: String,
    anchor: WindowAnchor,
    sidebar_collapsed: bool,
) -> Result<(), String> {
    let monitors = window.available_monitors().map_err(window_error)?;
    let current_layout =
        monitor_layout_id(&monitors.iter().map(monitor_geometry).collect::<Vec<_>>());
    if current_layout != layout_id {
        return Err("ディスプレイの接続状態が変わりました。一覧を更新してください。".into());
    }
    let target = monitors
        .iter()
        .find(|monitor| self::display_id(monitor) == display_id)
        .map(monitor_geometry)
        .ok_or("選んだディスプレイを確認できません。一覧を更新してください。")?;
    let mut before = actual_placement(&window)?;
    {
        let mut tracked = tracker
            .0
            .lock()
            .map_err(|_| "ウィンドウの表示状態を変更できません。")?;
        if tracked.restoring || tracked.mini_mode {
            return Err("カレンダーの通常表示で配置を変更してください。".into());
        }
        if before.maximized {
            before = WindowPlacement {
                maximized: true,
                ..tracked.state.clone()
            };
        }
        tracked.restoring = true;
    }
    let result =
        move_to_anchor(&window, &target, anchor, sidebar_collapsed).and_then(|placement| {
            if current_monitor_layout(&window)?.0 != layout_id {
                return Err(
                    "配置中にディスプレイの接続状態が変わりました。一覧を更新してください。".into(),
                );
            }
            persist_window_state(&layout_id, &placement)
                .map_err(|_| "ウィンドウの配置をこのPCに保存できませんでした。")?;
            Ok(placement)
        });
    if result.is_err() {
        let _ = set_calendar_placement(&window, &before, false, sidebar_collapsed);
    }
    let mut tracked = tracker
        .0
        .lock()
        .map_err(|_| "ウィンドウの表示状態を変更できません。")?;
    tracked.restoring = false;
    result.map(|placement| {
        tracked.layout_id = layout_id;
        tracked.state = placement;
        tracked.last_saved = std::time::Instant::now();
    })
}
