window.statusActionMatrix = {
  
    "queued": [
    { "id":"start", "type":"start", "label":"Start", "icon":"▶", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/start","method":"POST"}, "tooltip":"Starte den Download", "priority":10 },
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Cancel Job und entferne aus Queue", "priority":20 },
    { "id":"new_url", "type":"newUrl", "label":"Neue URL", "icon":"🔗", "confirm":false, "destructive":false, "server":null, "tooltip":"Neue Quelle angeben (z. B. Token erneuern)", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Fehlerprotokoll anzeigen", "priority":40 }
  ],

  "preparing": [
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Vorbereitung abbrechen", "priority":10 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Vorbereitungs-Log anzeigen", "priority":20 }
  ],

  "downloading": [
    { "id":"pause", "type":"pause", "label":"Pause", "icon":"⏸", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/pause","method":"POST"}, "tooltip":"Aktuellen Download pausieren", "priority":10 },
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Download stoppen und temporäre Dateien löschen", "priority":20 },
    { "id":"open_folder", "type":"openFolder", "label":"Ordner öffnen", "icon":"📁", "confirm":false, "destructive":false, "server":{"path":"/api/open_folder?path=:path","method":"GET"}, "tooltip":"Zielordner öffnen (Server-Operation)", "priority":30 },
    { "id":"inspect_segments", "type":"inspect", "label":"Segmente", "icon":"🔬", "confirm":false, "destructive":false, "server":null, "tooltip":"Liste der Segmente anzeigen", "priority":40 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Download-Log öffnen", "priority":50 }
  ],

  "paused": [
    { "id":"resume", "type":"resume", "label":"Fortsetzen", "icon":"▶", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/resume","method":"POST"}, "tooltip":"Download fortsetzen", "priority":10 },
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Job abbrechen", "priority":20 },
    { "id":"new_url", "type":"newUrl", "label":"Neue URL", "icon":"🔗", "confirm":false, "destructive":false, "server":null, "tooltip":"Neue Quelle angeben", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Log anzeigen", "priority":40 }
  ],

  "retrying": [
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Abbrechen während Retry", "priority":10 },
    { "id":"force_resume", "type":"forceResume", "label":"Erneut erzwingen", "icon":"⚠️", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/force_resume","method":"POST"}, "tooltip":"Forciertes Fortsetzen mit heuristischen Regeln", "priority":20 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Fehlerdetails ansehen", "priority":30 }
  ],

  "completed": [
    { "id":"open_folder", "type":"openFolder", "label":"Ordner öffnen", "icon":"📁", "confirm":false, "destructive":false, "server":{"path":"/api/open_folder?path=:path","method":"GET"}, "tooltip":"Fertigen Ordner öffnen", "priority":10 },
    { "id":"download_log", "type":"export", "label":"Job exportieren", "icon":"⬇️", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/export","method":"GET"}, "tooltip":"Job-Daten (JSON) herunterladen", "priority":20 },
    { "id":"delete", "type":"delete", "label":"Löschen", "icon":"🗑", "confirm":true, "destructive":true, "server":{"path":"/api/downloads/:id","method":"DELETE"}, "tooltip":"Job-Eintrag entfernen", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Abschluss-Log anzeigen", "priority":40 }
  ],

  "completed_partial": [
    { "id":"inspect_segments", "type":"inspect", "label":"Segmente prüfen", "icon":"🔬", "confirm":false, "destructive":false, "server":null, "tooltip":"Teile prüfen / eventuell neu herunterladen", "priority":10 },
    { "id":"open_folder", "type":"openFolder", "label":"Ordner öffnen", "icon":"📁", "confirm":false, "destructive":false, "server":{"path":"/api/open_folder?path=:path","method":"GET"}, "tooltip":"Ordner öffnen", "priority":20 },
    { "id":"delete", "type":"delete", "label":"Löschen", "icon":"🗑", "confirm":true, "destructive":true, "server":{"path":"/api/downloads/:id","method":"DELETE"}, "tooltip":"Job entfernen", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Log anzeigen", "priority":40 }
  ],

  "failed": [
    { "id":"retry", "type":"retry", "label":"Erneut versuchen", "icon":"🔁", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/retry","method":"POST"}, "tooltip":"Job neu starten (mit Retry-Strategie)", "priority":10 },
    { "id":"new_url", "type":"newUrl", "label":"Neue URL", "icon":"🔗", "confirm":false, "destructive":false, "server":null, "tooltip":"Neue Quelle liefern und prüfen", "priority":20 },
    { "id":"delete", "type":"delete", "label":"Löschen", "icon":"🗑", "confirm":true, "destructive":true, "server":{"path":"/api/downloads/:id","method":"DELETE"}, "tooltip":"Fehlerhaften Job entfernen", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Fehlerprotokoll anzeigen", "priority":40 }
  ],

  "broken": [
    { "id":"new_url", "type":"newUrl", "label":"Neue URL", "icon":"🔗", "confirm":false, "destructive":false, "server":null, "tooltip":"Neue Quelle angeben (z. B. Token aktualisieren)", "priority":10 },
    { "id":"retry", "type":"retry", "label":"Erneut versuchen", "icon":"🔁", "confirm":false, "destructive":false, "server":{"path":"/api/downloads/:id/retry","method":"POST"}, "tooltip":"Versuche Download erneut", "priority":20 },
    { "id":"delete", "type":"delete", "label":"Löschen", "icon":"🗑", "confirm":true, "destructive":true, "server":{"path":"/api/downloads/:id","method":"DELETE"}, "tooltip":"Job entfernen", "priority":30 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Fehlerdetails ansehen", "priority":40 }
  ],

  "cancelling": [
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Abbruch-Log anzeigen", "priority":10 }
  ],

  "cancelled": [
    { "id":"delete", "type":"delete", "label":"Löschen", "icon":"🗑", "confirm":true, "destructive":true, "server":{"path":"/api/downloads/:id","method":"DELETE"}, "tooltip":"Job entfernen", "priority":10 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Log anzeigen", "priority":20 }
  ],

  "waiting_for_url": [
    { "id":"new_url", "type":"newUrl", "label":"Neue URL", "icon":"🔗", "confirm":false, "destructive":false, "server":null, "tooltip":"Neue Quelle zuordnen, um fortzusetzen", "priority":10 },
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Job abbrechen", "priority":20 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Ursachen prüfen", "priority":30 }
  ],

  "verifying": [
    { "id":"cancel", "type":"cancel", "label":"Abbrechen", "icon":"⛔", "confirm":true, "destructive":false, "server":{"path":"/api/downloads/:id/cancel","method":"POST"}, "tooltip":"Verifikation abbrechen", "priority":10 },
    { "id":"show_log", "type":"log", "label":"Log", "icon":"📝", "confirm":false, "destructive":false, "server":null, "tooltip":"Verifikations-Log anzeigen", "priority":20 }
  ]
}