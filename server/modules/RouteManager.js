// server/modules/RouteManager.js
const express = require('express');
const path = require('path');
const CSVManager = require('./CSVManager');
const VideoUrl = require('../models/VideoUrl');
const VideoStreamAnalyzer = require('./VideoStreamAnalyzer');

class RouteManager {
    constructor(csvManager, webSocketManager, downloadManager) {
        this.csvManager = csvManager;
        this.webSocketManager = webSocketManager;
        this.downloadManager = downloadManager;
        this.router = express.Router();
        this.setupRoutes();

        this.streamAnalyzer = new VideoStreamAnalyzer({
            timeout: 30000,
            concurrency: 3,
            sampleSegmentHeads: 2
        });
    }

    // 👇 NEUE METHODE HIER EINFÜGEN:
    /**
     * Analysiert einen Stream asynchron und aktualisiert die Metadaten
     * @param {string} url - Die zu analysierende Video-URL
     * @param {string} timestamp - Der ursprüngliche Zeitstempel des Eintrags
     */
    async analyzeStream(url, timestamp) {
        try {
            console.log(`🎬 Starte Stream-Analyse für: ${url.substring(0, 100)}...`);
            
            const stream = await this.streamAnalyzer.analyze(url);
            
            console.log(`✅ Stream-Analyse erfolgreich:`, {
                type: stream.type,
                container: stream.container,
                segments: stream.segments.length,
                duration: stream.duration,
                size: stream.sizeBytes || stream.estimatedBytes
            });

            // Erweiterte Metadaten erstellen
            const enhancedMetadata = {
                // Bestehende Metadaten beibehalten
                ...this.extractBasicMetadata(stream),
                // Stream-spezifische Metadaten hinzufügen
                streamType: stream.type,
                container: stream.container,
                duration: stream.duration,
                totalSize: stream.sizeBytes || stream.estimatedBytes,
                videoCodec: stream.videoCodec,
                audioCodec: stream.audioCodec,
                resolution: stream.resolution,
                segmentsCount: stream.segments.length,
                variantsCount: stream.variants.length,
                audioTracks: stream.audioTracks.length,
                subtitles: stream.subtitles.length,
                // Raw-Daten für spätere Verwendung
                _streamAnalysis: stream.toJSON()
            };

            // CSV-Eintrag aktualisieren
            this.updateUrlWithEnhancedMetadata(url, timestamp, enhancedMetadata);
            
            return enhancedMetadata;

        } catch (error) {
            console.error('❌ Stream-Analyse fehlgeschlagen:', error.message);
            return null;
        }
    }

    /**
     * Extrahiert basis Metadaten aus dem Stream-Objekt
     */
    extractBasicMetadata(stream) {
        const metadata = {};
        
        if (stream.resolution) {
            metadata.resolution = stream.resolution;
        }
        
        if (stream.duration) {
            const hours = Math.floor(stream.duration / 3600);
            const minutes = Math.floor((stream.duration % 3600) / 60);
            const seconds = Math.floor(stream.duration % 60);
            metadata.duration = `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
        
        if (stream.sizeBytes || stream.estimatedBytes) {
            const sizeBytes = stream.sizeBytes || stream.estimatedBytes;
            metadata.size = this.formatFileSize(sizeBytes);
        }
        
        if (stream.container) {
            metadata.container = stream.container;
        }
        
        return metadata;
    }

    /**
     * Aktualisiert einen URL-Eintrag mit erweiterten Metadaten
     */
    updateUrlWithEnhancedMetadata(url, timestamp, enhancedMetadata) {
        try {
            const allUrls = this.csvManager.getAllVideoUrls();
            const urlIndex = allUrls.findIndex(entry => 
                entry.url === url && entry.timestamp === timestamp
            );
            
            if (urlIndex !== -1) {
                // Metadaten mergen
                const existingMetadata = allUrls[urlIndex].metadata || {};
                allUrls[urlIndex].metadata = { ...existingMetadata, ...enhancedMetadata };
                
                // CSV speichern
                this.csvManager.saveAllVideoUrls(allUrls);
                
                // Frontend über Update informieren
                this.webSocketManager.broadcast({
                    type: "url_updated",
                    data: allUrls[urlIndex]
                });
                
                console.log(`📊 Metadaten aktualisiert für: ${url.substring(0, 80)}...`);
            }
        } catch (error) {
            console.error('Fehler beim Aktualisieren der Metadaten:', error);
        }
    }

    /**
     * Hilfsfunktion für Dateigrößen-Formatierung
     */
    formatFileSize(bytes) {
        if (!bytes) return '?';
        const units = ['B', 'KB', 'MB', 'GB'];
        let i = 0;
        while (bytes >= 1024 && i < units.length - 1) {
            bytes /= 1024;
            i++;
        }
        return bytes.toFixed(1) + ' ' + units[i];
    }

    setupRoutes() {
        // Cache-Control für JS und CSS Dateien
        this.router.get('*.js', (req, res, next) => {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            next();
        });
        
        this.router.get('*.css', (req, res, next) => {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            next();
        });

        // Root Route - redirect to frontend
        this.router.get('/', (req, res) => {
            res.redirect('/uscf.html');
        });

        
        
         // 👇 NEUE ROUTES FÜR SAVEPATHS HINZUFÜGEN
    this.router.post('/api/savepaths', (req, res) => {
        try {
            const { path } = req.body;
            
            if (!path) {
                return res.status(400).json({
                    status: "error",
                    message: "Pfad ist erforderlich"
                });
            }

            // Hier würden wir den Pfad in einer separaten CSV speichern
            // Für jetzt einfach loggen
            console.log('💾 Pfad gespeichert:', path);
            
            res.json({
                status: "ok",
                message: "Pfad gespeichert",
                path: path
            });
            
        } catch (error) {
            console.error('Error in /api/savepaths:', error);
            res.status(500).json({
                status: "error", 
                message: error.message
            });
        }
    });

    this.router.post('/api/savepaths/select', (req, res) => {
        try {
            const { path } = req.body;
            
            if (!path) {
                return res.status(400).json({
                    status: "error",
                    message: "Pfad ist erforderlich"
                });
            }

            // Hier würden wir den ausgewählten Pfad speichern
            console.log('🎯 Pfad ausgewählt:', path);
            
            res.json({
                status: "ok",
                message: "Pfad ausgewählt",
                path: path
            });
            
        } catch (error) {
            console.error('Error in /api/savepaths/select:', error);
            res.status(500).json({
                status: "error", 
                message: error.message
            });
        }
    });

    // OPTIONAL: Ausgewählten Pfad abrufen
    this.router.get('/api/savepaths/selected', (req, res) => {
        try {
            // Hier würden wir den zuletzt ausgewählten Pfad aus der CSV laden
            const selectedPath = "D:\\DEV\\64\\workspace\\uscs\\downloads"; // Platzhalter
            
            res.json({
                status: "ok",
                path: selectedPath
            });
            
        } catch (error) {
            console.error('Error in /api/savepaths/selected:', error);
            res.status(500).json({
                status: "error", 
                message: error.message
            });
        }
    });

    // DELETE Route für Pfad-Löschen
    this.router.delete('/api/savepaths', (req, res) => {
        try {
            const { path } = req.body;
            
            if (!path) {
                return res.status(400).json({
                    status: "error",
                    message: "Pfad ist erforderlich"
                });
            }

            console.log('🗑️ Pfad gelöscht:', path);
            
            res.json({
                status: "ok",
                message: "Pfad gelöscht"
            });
            
        } catch (error) {
            console.error('Error in DELETE /api/savepaths:', error);
            res.status(500).json({
                status: "error", 
                message: error.message
            });
        }
    });

    // GET Route für alle Pfade
    this.router.get('/api/savepaths', (req, res) => {
        try {
            // Hier später aus CSV laden, erstmal Mock
            const paths = [
                "D:\\DEV\\64\\workspace\\uscs\\downloads",
                "C:\\Users\\Public\\Downloads",
                "D:\\VIDEOS"
            ];
            
            res.json({
                status: "ok",
                paths: paths
            });
            
        } catch (error) {
            console.error('Error in GET /api/savepaths:', error);
            res.status(500).json({
                status: "error", 
                message: error.message
            });
        }
    });



        
        
        
        // URL empfangen und speichern
        this.router.post('/send_url', (req, res) => {
            try {
                const data = req.body;
                if (!data.url) {
                    throw new Error("Missing url");
                }

                // VideoUrl Objekt erstellen
                const videoUrl = new VideoUrl({
                    url: data.url,
                    info: data.info || '',
                    page: data.page || '',
                    source: data.source || 'usc-userscript',
                    metadata: data.metadata || {}
                });

                // In CSV speichern
                this.csvManager.appendVideoUrl(videoUrl);

                // An alle Frontends senden
                this.webSocketManager.broadcast({
                    type: "new_url",
                    data: videoUrl
                });

                // 👇 ASYNCHRONE STREAM-ANALYSE STARTEN
                this.analyzeStream(data.url, videoUrl.timestamp)
                    .then(enhancedMetadata => {
                        if (enhancedMetadata) {
                            console.log(`🎉 Erweiterte Metadaten analysiert für: ${data.url.substring(0, 80)}...`);
                        }
                    })
                    .catch(error => {
                        console.error('Stream-Analyse im Hintergrund fehlgeschlagen:', error);
                    });

                // ✅ KORREKTE POSITION: Nur EIN res.json() Aufruf
                res.json({ 
                    status: "ok", 
                    message: "USCS bestätigt",
                    data: videoUrl 
                });

            } catch (error) {
                // ✅ KORREKTE POSITION: Nur EIN error handling
                console.error('Error in /send_url:', error);
                res.status(400).json({ 
                    status: "error", 
                    message: error.message 
                });
            }
        }); // ✅ ENDE der Route

        
        
        console.log('✅ RouteManager geladen - Verfügbare Routes:');
        console.log('- POST /api/savepaths');
        console.log('- POST /api/savepaths/select'); 
        console.log('- GET /api/savepaths/selected');
            
        
        // Alle URLs als CSV zurückgeben
        this.router.get('/list', (req, res) => {
            try {
                const videoUrls = this.csvManager.getAllVideoUrls();
                const csvHeader = "timestamp,url,info,page,source,status,metadata\n";
                const csvContent = videoUrls.map(url => url.toCSVLine()).join('');
                
                res.type('text/csv');
                res.send(csvHeader + csvContent);
            } catch (error) {
                console.error('Error in /list:', error);
                res.status(500).json({ 
                    status: "error", 
                    message: "Fehler beim Lesen der Daten" 
                });
            }
        });

        // Server Statistik
        this.router.get('/stats', (req, res) => {
            try {
                const videoUrls = this.csvManager.getAllVideoUrls();
                const stats = {
                    total_urls: videoUrls.length,
                    server_uptime: process.uptime(),
                    connected_clients: this.webSocketManager.getClientCount(),
                    version: "2.0.0"
                };
                
                res.json(stats);
            } catch (error) {
                console.error('Error in /stats:', error);
                res.status(500).json({ 
                    status: "error", 
                    message: "Fehler beim Laden der Statistik" 
                });
            }
        });

       // In RouteManager.js - /download Route:
        this.router.post('/download', (req, res) => {
            try {
                console.log('📨 EMPFANGENE DOWNLOAD-DATEN:', JSON.stringify(req.body, null, 2)); // 👈 Detailliertes Logging
                
                const { jobId, url, filename, path: customPath, metadata } = req.body;
                
                console.log('🔍 Einzelne Felder:', { jobId, url, filename, customPath });
                
                // VALIDIERUNG
                if (!jobId) {
                    console.log('❌ Fehlende jobId');
                    return res.status(400).json({
                        status: 'error',
                        message: 'Fehlende jobId'
                    });
                }
                if (!url) {
                    console.log('❌ Fehlende url');
                    return res.status(400).json({
                        status: 'error', 
                        message: 'Fehlende url'
                    });
                }
                if (!filename) {
                    console.log('❌ Fehlende filename');
                    return res.status(400).json({
                        status: 'error',
                        message: 'Fehlende filename'
                    });
                }
                
                console.log('📥 Starte ECHTEN Download:', { 
                    jobId, 
                    url: url.substring(0, 100), 
                    filename,
                    customPath 
                });
                
                // ECHTEN Download starten
                this.downloadManager.startDownload(jobId, url, filename, customPath);
                
                res.json({
                    status: 'queued',
                    message: 'Download in Warteschlange',
                    jobId: jobId
                });
                
            } catch (error) {
                console.error('❌ Error in /download:', error);
                res.status(500).json({
                    status: 'error',
                    message: error.message
                });
            }
        });
    }

    getRouter() {
        return this.router;
    }
}

module.exports = RouteManager;