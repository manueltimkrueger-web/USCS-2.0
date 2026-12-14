class TableManager {

    constructor(notificationManager, downloadManager) {
        this.notificationManager = notificationManager;
        this.downloadManager = downloadManager;
        this.tableBody = $('#urlTable tbody');
        
        // 👇 ActionRenderer initialisieren
        this.actionRenderer = new ActionRenderer(
            ActionHelper, 
            statusActionMatrix, 
            notificationManager,
            {
                onExecute: (action, job, $btn) => this.handleAction(action, job, $btn)
            }
        );
        
        this.systemState = {
            activeDownloadsSize: 0,
            maxParallel: 2
        };
        
        console.log('✅ TableManager mit DownloadManager initialisiert:', !!downloadManager);
        
        this.bindEvents();

        
        // 👇 EXISTIERENDE ZEILEN KONVERTIEREN
        setTimeout(() => {
            this.convertExistingRowsToJobSystem();
        }, 500);



    }

    onDownloadClick(url) {
        // 👇 Jetzt den DownloadManager verwenden statt nur Notification
        if (this.downloadManager && typeof this.downloadManager.startDownload === 'function') {
            console.log('🚀 Starte Download für:', url);
            this.downloadManager.startDownload(url, {});
        } else {
            this.notificationManager.showError('DownloadManager nicht verfügbar');
            console.error('DownloadManager nicht verfügbar:', this.downloadManager);
        }
    }

    bindEvents() {
        // Tastatur-Shortcuts
        $(document).keydown((e) => {
            if (e.key === 'Escape') {
                this.closeModals();
            }
        });
    }


    addRow(urlData) {
        // Stelle sicher, dass jeder Job einen Status hat
        const job = {
            ...urlData,
            status: urlData.status || 'queued', // 👈 Default Status
            id: urlData.timestamp || 'job_' + Date.now() // 👈 Job ID
        };
        
        const row = this.createRow(job);
        this.tableBody.prepend(row);
        
        // Job-Daten in row speichern für ActionRenderer
        row.data('job-data', job);
        
        setTimeout(() => row.removeClass('new-url'), 1000);
        return row;
    }


    // In TableManager.js - createRow Methode erweitern
    createRow(urlData) {
        const row = $('<tr>').addClass('new-url').attr('data-full-url', urlData.url); // 👈 HIER HINZUFÜGEN
        const metadata = this.extractMetadata(urlData);
        
        // Zeitstempel
        row.append($('<td>').addClass('timestamp').text(Formatter.formatTimestamp(urlData.timestamp)));
        
        // URL (gekürzt)
        row.append($('<td>').addClass('url').text(Formatter.truncateUrl(urlData.url)));
        
        // METADATEN-SPALTEN
        row.append($('<td>').addClass('resolution').text(metadata.resolution || '?'));
        row.append($('<td>').addClass('duration').text(metadata.duration || '?'));
        row.append($('<td>').addClass('size').text(metadata.size || '?'));
        row.append($('<td>').addClass('bitrate').text(metadata.bitrate || '?'));
        row.append($('<td>').addClass('container').text(metadata.container || '?'));
        
        // 👇 NEUE SPALTE: Download Fortschritt
        row.append($('<td>').addClass('download-status').append(this.createProgressBar()));
        
        // Seite (gekürzt)
        row.append($('<td>').addClass('page').text(Formatter.truncateUrl(urlData.page)));
        
        // Quelle
        row.append($('<td>').addClass('source').text(urlData.source));
        
        // Status
        row.append($('<td>').addClass('status').text(urlData.status));
        
        // Aktionen
        row.append(this.createActionsCell(urlData, metadata));
        
        return row;
    }




    // In TableManager - Existierende Zeilen auf Job-System umstellen
    convertExistingRowsToJobSystem() {
        const rows = this.tableBody.find('tr');
        console.log(`🔄 Konvertiere ${rows.length} existierende Zeilen zu Job-System...`);
        
        rows.each((index, row) => {
            const $row = $(row);
            const url = $row.find('.url').text();
            const timestamp = $row.find('.timestamp').text();
            
            // Job-Daten aus existierender Zeile extrahieren
            const job = {
                id: timestamp || 'job_' + Date.now() + '_' + index,
                url: url,
                status: 'queued', // 👈 Default Status für bestehende URLs
                progress: { percent: 0 },
                canResume: true,
                timestamp: timestamp,
                // Weitere Metadaten aus existing row...
            };
            
            // Zeile neu aufbauen mit Job-System
            const newRow = this.createRow(job);
            $row.replaceWith(newRow);
        });
        
        console.log('✅ Alle Zeilen auf Job-System umgestellt');
    }












    createProgressBar() {
        return $('<div>').addClass('download-progress').html(`
            <div class="progress-container" style="display: none;">
                <div class="progress-bar">
                    <div class="progress-fill" style="width: 0%"></div>
                </div>
                <div class="progress-text">0%</div>
                <div class="progress-stats">
                    <span class="downloaded">0 MB</span> / 
                    <span class="total">0 MB</span> - 
                    <span class="speed">0 MB/s</span>
                </div>
            </div>
            <div class="download-controls" style="display: none;">
                <button class="btn-pause">⏸️</button>
                <button class="btn-resume">▶️</button>
                <button class="btn-cancel">❌</button>
            </div>
        `);
    }

    extractMetadata(urlData) {
        // Zuerst aus dem metadata Feld lesen
        let metadata = Parser.parseMetadata(urlData.metadata);
        
        // Fallback: Aus der Info-Spalte parsen
        if (Object.keys(metadata).length === 0) {
            metadata = Parser.parseInfoToMetadata(urlData.info);
        }
        
        return metadata;
    }






    // In TableManager - createActionsCell ersetzen:
    createActionsCell(job, metadata) {
        const actions = $('<td>').addClass('actions');
        const actionContainer = $('<div class="action-container"></div>');
        
        // 👇 ActionRenderer verwenden
        this.actionRenderer.renderJobActions(job, this.systemState, actionContainer);
        
        actions.append(actionContainer);
        return actions;
    }





    // In TableManager - WebSocket Updates
    // (Falls du WebSocket für Progress-Updates hast)
    updateSystemState(newState) {
        this.systemState = { ...this.systemState, ...newState };
        // Alle Action-Buttons neu rendern
        this.refreshAllActionButtons();
    }

    refreshAllActionButtons() {
        this.tableBody.find('tr').each((index, row) => {
            const $row = $(row);
            const job = $row.data('job-data'); // Job-Daten aus row data
            const actionContainer = $row.find('.action-container');
        
            if (job && actionContainer.length) {
                this.actionRenderer.renderJobActions(job, this.systemState, actionContainer);
            }
        });
    }








    // In TableManager - Action Handling
    handleAction(action, job, $btn) {
        console.log('🚀 Action ausgeführt:', action.id, 'für Job:', job.id);
        
        // Server-API Aufrufe basierend auf action.server
        if (action.server && action.server.path) {
            const url = this.actionRenderer.buildServerPath(action.server.path, job);
            return $.ajax({
                url: url,
                method: action.server.method,
                contentType: 'application/json',
                data: JSON.stringify({ jobId: job.id }),
                dataType: 'json'
            }).then(response => {
                this.notificationManager.showSuccess(`Aktion "${action.label}" erfolgreich`);
                return response;
            }).catch(error => {
                this.notificationManager.showError(`Aktion fehlgeschlagen: ${error.statusText}`);
                throw error;
            });
        } else {
            // Client-seitige Aktionen (new_url, show_log, etc.)
            return this.handleClientAction(action, job, $btn);
        }
    }

    handleClientAction(action, job, $btn) {
        switch (action.id) {
            case 'new_url':
                return this.handleNewUrlAction(job);
            case 'show_log':
                return this.handleShowLogAction(job);
            case 'inspect_segments':
                return this.handleInspectSegmentsAction(job);
            default:
                console.warn('Unbekannte Client-Action:', action.id);
                return Promise.resolve();
        }
    }

    handleNewUrlAction(job) {
        const newUrl = prompt('Neue URL für diesen Job eingeben:', job.url || '');
        if (newUrl) {
            console.log('🔗 Neue URL zugewiesen:', newUrl);
            // Hier später Server-API für URL-Update aufrufen
            this.notificationManager.showInfo('Neue URL wurde zugewiesen - Analyse läuft...');
            return Promise.resolve();
        }
        return Promise.reject(new Error('URL Eingabe abgebrochen'));
    }




// In TableManager - onDownloadClick anpassen
    onDownloadClick(url, metadata = {}) {
        if (this.downloadManager && typeof this.downloadManager.startDownload === 'function') {
            console.log('🚀 Starte Download für:', url, 'mit Metadaten:', metadata);
            
            // Job-Status auf "preparing" setzen
            const jobRow = this.findRowByUrl(url);
            if (jobRow) {
                const job = jobRow.data('job-data');
                if (job) {
                    job.status = 'preparing';
                    jobRow.data('job-data', job);
                    this.refreshActionButtons(jobRow);
                }
            }
            
            this.downloadManager.startDownload(url, metadata);
        } else {
            this.notificationManager.showError('DownloadManager nicht verfügbar');
        }
    }




    onCopyClick(url) {
        navigator.clipboard.writeText(url);
        this.notificationManager.showSuccess('✅ URL kopiert: ' + Formatter.truncateUrl(url));
    }

    onInfoClick(metadata, urlData) {
        this.showMetadataModal(metadata, urlData);
    }

    onDeleteClick(row, urlData) {
        if (confirm('Möchten Sie diesen Eintrag wirklich löschen?\n\nURL: ' + Formatter.truncateUrl(urlData.url, 100))) {
            row.fadeOut(300, () => {
                row.remove();
                this.notificationManager.showInfo('🗑️ Eintrag gelöscht');
            });
        }
    }

    showMetadataModal(metadata, urlData) {
        const details = Object.entries(metadata)
            .map(([key, value]) => `<tr><td><strong>${Formatter.formatMetadataKey(key)}:</strong></td><td>${value}</td></tr>`)
            .join('');
        
        const modal = $('<div>').addClass('metadata-modal')
            .css({
                'position': 'fixed',
                'top': '50%',
                'left': '50%',
                'transform': 'translate(-50%, -50%)',
                'background': '#222',
                'padding': '20px',
                'border-radius': '8px',
                'z-index': '10000',
                'color': 'white',
                'border': '2px solid #6cf',
                'max-width': '500px',
                'width': '90%',
                'max-height': '80vh',
                'overflow-y': 'auto'
            })
            .html(`
                <div style="text-align: center; margin-bottom: 15px;">
                    <h3 style="margin: 0; color: #6cf;">🎬 Video Metadaten</h3>
                </div>
                <table style="width: 100%; border-collapse: collapse;">
                    ${details || '<tr><td colspan="2" style="text-align: center;">Keine Metadaten verfügbar</td></tr>'}
                </table>
                ${urlData.url ? `<div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #444;">
                    <strong>URL:</strong><br>
                    <span style="font-size: 11px; word-break: break-all;">${urlData.url}</span>
                </div>` : ''}
                <div style="text-align: center; margin-top: 15px;">
                    <button class="btn-close-metadata" style="padding: 8px 16px; background: #6cf; color: white; border: none; border-radius: 4px; cursor: pointer;">Schließen</button>
                </div>
            `);
        
        // Overlay
        const overlay = $('<div>').addClass('modal-overlay')
            .css({
                'position': 'fixed',
                'top': '0',
                'left': '0',
                'width': '100%',
                'height': '100%',
                'background': 'rgba(0,0,0,0.7)',
                'z-index': '9999'
            });
        
        $('body').append(overlay, modal);
        
        // Schließen-Button
        modal.find('.btn-close-metadata').click(() => this.closeModals());
        
        // Klick außerhalb schließt Modal
        overlay.click(() => this.closeModals());
    }

    closeModals() {
        $('.metadata-modal').remove();
        $('.modal-overlay').remove();
    }

    clear() {
        this.tableBody.empty();
    }

    getRowCount() {
        return this.tableBody.find('tr').length;
    }
}