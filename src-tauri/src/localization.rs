use serde::{Deserialize, Serialize};
use tauri::{menu::MenuItem, AppHandle, Manager, Wry};

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Language {
    #[default]
    Ja,
    En,
}

impl Language {
    pub(crate) fn text<T>(self, japanese: T, english: T) -> T {
        match self {
            Self::Ja => japanese,
            Self::En => english,
        }
    }

    pub(super) fn show_calendar(self) -> &'static str {
        self.text("カレンダーを表示", "Show calendar")
    }

    pub(super) fn quit(self) -> &'static str {
        self.text("終了", "Quit")
    }
}

pub(super) struct TrayLabels {
    pub show: MenuItem<Wry>,
    pub quit: MenuItem<Wry>,
}

fn preference_path() -> Result<std::path::PathBuf, String> {
    let (_, path) = super::storage::current_paths()?;
    Ok(path.with_extension("language.json"))
}

#[tauri::command]
pub(super) fn get_interface_language() -> Option<Language> {
    super::read_json_with_recovery(&preference_path().ok()?)
        .ok()
        .flatten()
}

#[tauri::command]
pub(super) fn set_interface_language(app: AppHandle, language: Language) -> Result<(), String> {
    if get_interface_language() != Some(language) {
        super::write_json_with_backup(&preference_path()?, &language)?;
    }
    let labels = app.state::<TrayLabels>();
    labels
        .show
        .set_text(language.show_calendar())
        .map_err(|error| error.to_string())?;
    labels
        .quit
        .set_text(language.quit())
        .map_err(|error| error.to_string())?;
    Ok(())
}
