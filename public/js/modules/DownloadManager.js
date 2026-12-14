// public/js/modules/DownloadManager.js - KORRIGIERTE Version
class DownloadManager {
    constructor(notificationManager, webSocketManager) {
        this.notificationManager = notificationManager;
        this.webSocketManager = webSocketManager;
        this.activeDownloads = new Map();

        // FileDialogManager initialisieren
        this.fileDialog = new FileDialogManager({
            loadUrl: '/api/savepaths',
            addUrl: '/api/savepaths',
            selectUrl: '/api/savepaths/select',
            deleteUrl: '/api/savepaths'
        });
        
        console.log('✅ DownloadManager mit FileDialog initialisiert');        
        
        this.setupControlHandlers(); // 👈 Hinzufügen
        console.log('✅ DownloadManager mit Controls initialisiert');

        this.setupWebSocketHandlers();
    }

    setupWebSocketHandlers() {
        // WebSocket Handler setup - warten bis Verbindung da ist
        const setup = () => {
            if (this.webSocketManager && this.webSocketManager.ws) {
                this.webSocketManager.ws.addEventListener('message', (event) => {
                    try {
                        const message = JSON.parse(event.data);
                        if (message.type === 'download_progress') {
                            this.updateDownloadProgress(message.data);
                        }
                    } catch (e) {
                        console.error('WebSocket message error:', e);
                    }
                });
                console.log('✅ WebSocket Handler eingerichtet');
            } else {
                setTimeout(setup, 500);
            }
        };
        setup();
    }

    async startDownload(url, metadata = {}) {
        try {
            console.log('🔄 startDownload aufgerufen mit:', { 
                url: url, 
                metadata: metadata 
            });

            // 1. Dateinamen abfragen
            const defaultName = this.generateFilename(url, metadata);
            const filename = prompt('Dateiname für Download:', defaultName);
            
            if (!filename) {
                console.log('❌ Download abgebrochen durch Benutzer');
                return;
            }

            // 2. FileDialog für Pfad-Auswahl anzeigen
            this.fileDialog.showDialog(async (selectedPath) => {
                console.log('📁 Ausgewählter Pfad:', selectedPath);
                
                const jobId = 'dl_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
                
                console.log('🚀 Sende Download-Request:', {
                    jobId: jobId,
                    url: url,
                    filename: filename,
                    path: selectedPath,
                    metadata: metadata
                });

                try {
                    // 👇 KORREKTUR: $.ajax mit JSON anstatt $.post
                    const response = await $.ajax({
                        url: '/download',
                        method: 'POST',
                        contentType: 'application/json', // 👈 WICHTIG!
                        data: JSON.stringify({          // 👈 WICHTIG!
                            jobId: jobId,
                            url: url,
                            filename: filename,
                            path: selectedPath,
                            metadata: metadata
                        }),
                        dataType: 'json',
                        timeout: 10000
                    });

                    console.log('📨 Server Response:', response);

                    if (response.status === 'queued') {
                        this.notificationManager.showSuccess(`Download gestartet: ${filename}`);
                        this.addToActiveDownloads(jobId, url, filename);
                    } else {
                        this.notificationManager.showError('Download fehlgeschlagen: ' + response.message);
                    }

                } catch (error) {
                    console.error('❌ Download Request fehlgeschlagen:', error);
                    console.error('Fehlerdetails:', {
                        status: error.status,
                        statusText: error.statusText,
                        responseText: error.responseText
                    });
                    this.notificationManager.showError('Download fehlgeschlagen: ' + (error.responseJSON?.message || error.statusText));
                }
            });

        } catch (error) {
            console.error('❌ Download Fehler:', error);
            this.notificationManager.showError('Download fehlgeschlagen: ' + error.message);
        }
    }

    // 👇 VERBESSERTE Dateinamen-Generierung
    generateFilename(url, metadata) {
        try {
            console.log('🔧 Generiere Dateiname für:', url);
            
            const urlObj = new URL(url);
            const pathname = urlObj.pathname;
            
            // 1. Basis-Dateiname aus URL extrahieren
            let baseName = pathname.split('/').pop() || 'video';
            
            // 2. Query-Parameter entfernen
            baseName = baseName.split('?')[0];
            
            // 3. Prüfe ob baseName bereits eine Erweiterung hat
            const hasExtension = baseName.includes('.') && baseName.lastIndexOf('.') > 0;
            
            let finalName, finalExt;
            
            if (hasExtension) {
                // Fall 1: URL hat bereits Erweiterung (z.B. "video.mp4")
                finalName = baseName;
                finalExt = baseName.split('.').pop();
            } else {
                // Fall 2: URL hat keine Erweiterung (z.B. "video")
                finalExt = this.determineExtension(url, metadata);
                finalName = `${baseName}.${finalExt}`;
            }
            
            // 4. Säubere den Dateinamen
            finalName = finalName.replace(/[^a-zA-Z0-9._-]/g, '_');
            
            console.log('📝 Finaler Dateiname:', { 
                original: baseName, 
                final: finalName, 
                extension: finalExt 
            });
            
            return finalName;
            
        } catch (e) {
            console.error('❌ Fehler bei Dateinamen-Generierung:', e);
            return `video_${Date.now()}.mp4`;
        }
    }

    determineExtension(url, metadata) {
        // Priorität 1: Aus Metadaten
        if (metadata.container) {
            return metadata.container.toLowerCase();
        }
        
        // Priorität 2: Aus URL-Pfad
        const pathname = new URL(url).pathname;
        const fromPath = pathname.split('.').pop();
        if (fromPath && fromPath.length <= 5 && !fromPath.includes('/')) {
            return fromPath.toLowerCase();
        }
        
        // Fallback
        return 'mp4';
    }


    addToActiveDownloads(jobId, url, filename) {
        this.activeDownloads.set(jobId, {
            id: jobId,
            url: url,
            filename: filename,
            progress: 0,
            downloaded: 0,
            total: 0,
            status: 'queued',
            startTime: Date.now()
        });
        
        this.updateDownloadUI();
    }

 // In DownloadManager.js - updateDownloadProgress Methode erweitern
    updateDownloadProgress(data) {
        const download = this.activeDownloads.get(data.id);
        if (download) {
            Object.assign(download, data);
            this.updateProgressUI(download);
            
            // Auto-remove completed downloads after 10 seconds
            if (data.status === 'completed') {
                setTimeout(() => {
                    this.activeDownloads.delete(data.id);
                    this.updateProgressUI(download); // Final update
                }, 10000);
            }
        }
    }

    updateProgressUI(download) {
        // Finde die Tabellenzeile für diesen Download
        const row = this.findTableRowByUrl(download.url);
        if (!row) return;
        
        const progressContainer = row.find('.download-progress');
        const progressFill = progressContainer.find('.progress-fill');
        const progressText = progressContainer.find('.progress-text');
        const progressStats = progressContainer.find('.progress-stats');
        const controls = progressContainer.find('.download-controls');
        
        // Zeige Progress-Container nur bei aktiven Downloads
        if (download.status !== 'queued' && download.status !== 'completed') {
            progressContainer.find('.progress-container').show();
            controls.show();
        }
        
        // Update Progress Bar
        const percent = Math.round(download.progress);
        progressFill.css('width', percent + '%');
        progressText.text(percent + '%');
        
        // Update Stats
        const downloadedMB = (download.downloaded / (1024 * 1024)).toFixed(1);
        const totalMB = download.total ? (download.total / (1024 * 1024)).toFixed(1) : '?';
        const speedMB = (download.speed / (1024 * 1024)).toFixed(1);
        
        progressStats.html(`
            <span class="downloaded">${downloadedMB} MB</span> / 
            <span class="total">${totalMB} MB</span> - 
            <span class="speed">${speedMB} MB/s</span>
        `);
        
        // Update Controls basierend auf Status
        this.updateControls(controls, download.status);

        console.log('🔍 Suche Row für URL:', download.url);
        console.log('📊 Gefundene Row:', this.findTableRowByUrl(download.url));

        console.log('🔄 updateProgressUI für:', download.url);
        console.log('🔍 Gefundene Row:', !!row);
    }

    findTableRowByUrl(url) {
        // Durchsuche alle Tabellenzeilen nach der URL
        const rows = $('#urlTable tbody tr');
        for (let i = 0; i < rows.length; i++) {
            const row = $(rows[i]);
            const rowUrl = row.find('.url').text();
            if (rowUrl === url) {
                return row;
            }
        }
        return null;
    }

    updateControls(controls, status) {
        const btnPause = controls.find('.btn-pause');
        const btnResume = controls.find('.btn-resume');
        const btnCancel = controls.find('.btn-cancel');
        
        // Reset all
        btnPause.hide();
        btnResume.hide();
        btnCancel.show();
        
        switch (status) {
            case 'downloading':
                btnPause.show();
                btnResume.hide();
                break;
            case 'paused':
                btnPause.hide();
                btnResume.show();
                break;
            case 'completed':
            case 'error':
                controls.hide();
                break;
        }
    }

    updateDownloadUI() {
        // Einfaches UI Update - später erweitern
        const activeCount = this.activeDownloads.size;
        if (activeCount > 0) {
            console.log(`📊 Aktive Downloads: ${activeCount}`, 
                Array.from(this.activeDownloads.values()));
        }
    }

    formatProgress(download) {
        if (!download.total) return 'Warte...';
        
        const downloadedMB = (download.downloaded / (1024 * 1024)).toFixed(1);
        const totalMB = (download.total / (1024 * 1024)).toFixed(1);
        const percent = Math.round(download.progress);
        
        return `${downloadedMB} MB / ${totalMB} MB - ${percent}%`;
    }

    // In DownloadManager.js - Control Handler hinzufügen
    setupControlHandlers() {
        // Event Delegation für Control-Buttons
        $(document).on('click', '.btn-pause', (e) => {
            const row = $(e.target).closest('tr');
            const url = row.find('.url').text();
            this.pauseDownload(url);
        });
        
        $(document).on('click', '.btn-resume', (e) => {
            const row = $(e.target).closest('tr');
            const url = row.find('.url').text();
            this.resumeDownload(url);
        });
        
        $(document).on('click', '.btn-cancel', (e) => {
            const row = $(e.target).closest('tr');
            const url = row.find('.url').text();
            this.cancelDownload(url);
        });
    }

    // Füge diese Methoden zum DownloadManager hinzu
    pauseDownload(url) {
        const download = this.findDownloadByUrl(url);
        if (download) {
            console.log('⏸️ Pause Download:', download.filename);
            // TODO: Server API für Pause implementieren
            download.status = 'paused';
            this.updateProgressUI(download);
        }
    }

    resumeDownload(url) {
        const download = this.findDownloadByUrl(url);
        if (download) {
            console.log('▶️ Resume Download:', download.filename);
            // TODO: Server API für Resume implementieren
            download.status = 'downloading';
            this.updateProgressUI(download);
        }
    }

    cancelDownload(url) {
        const download = this.findDownloadByUrl(url);
        if (download) {
            console.log('❌ Cancel Download:', download.filename);
            // TODO: Server API für Cancel implementieren
            this.activeDownloads.delete(download.id);
            this.hideProgressUI(url);
        }
    }

    findDownloadByUrl(url) {
        for (let [id, download] of this.activeDownloads) {
            if (download.url === url) {
                return download;
            }
        }
        return null;
    }

    hideProgressUI(url) {
        const row = this.findTableRowByUrl(url);
        if (row) {
            row.find('.download-progress .progress-container').hide();
            row.find('.download-progress .download-controls').hide();
        }
    }

    findTableRowByUrl(fullUrl) {
        // Entferne Protokoll und www für besseres Matching
        const cleanFullUrl = fullUrl.replace(/^https?:\/\/(www\.)?/, '');
        
        const rows = $('#urlTable tbody tr');
        let bestMatch = null;
        
        rows.each((i, row) => {
            const $row = $(row);
            const rowUrl = $row.find('.url').text().trim();
            const cleanRowUrl = rowUrl.replace(/^https?:\/\/(www\.)?/, '');
            
            // Exakter Match oder Teil-Match
            if (cleanFullUrl.includes(cleanRowUrl) || cleanRowUrl.includes(cleanFullUrl.substring(0, 30))) {
                bestMatch = $row;
                return false; // Loop beenden
            }
        });
        
        if (!bestMatch) {
            console.log('❌ Keine Tabellenzeile gefunden für:', cleanFullUrl.substring(0, 50));
            console.log('🔍 Verfügbare URLs:', rows.map((i, row) => $(row).find('.url').text().trim()).get());
        }
        
        return bestMatch;
    }
}