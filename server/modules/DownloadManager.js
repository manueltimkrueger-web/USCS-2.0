// server/modules/DownloadManager.js
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

class DownloadManager {
    constructor(webSocketManager, config) {
        this.webSocketManager = webSocketManager;
        this.config = config;
        this.downloads = new Map(); // Active downloads
        this.queue = []; // Download queue
        this.maxConcurrent = 2; // Max parallel downloads
        
        this.ensureDownloadDir();
    }

    ensureDownloadDir() {
        const downloadPath = path.join(process.cwd(), 'downloads');
        if (!fs.existsSync(downloadPath)) {
            fs.mkdirSync(downloadPath, { recursive: true });
        }
    }

  async startDownload(jobId, url, filename, customPath = null) {
        try {
            // BESSERE VALIDIERUNG die nicht abstürzt
            if (!jobId || !url || !filename) {
                console.error('❌ Fehlende Parameter:', { jobId, url, filename });
                throw new Error('Missing required parameters: jobId, url or filename');
            }
            
            const downloadPath = customPath || path.join(process.cwd(), 'downloads');
            
            // Sicherstellen dass filename ein String ist
            const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
            const filepath = path.join(downloadPath, safeFilename);
            
            console.log(`📥 Starte Download: ${safeFilename} -> ${filepath}`);
            
            const job = {
                id: jobId,
                url: url,
                filename: safeFilename,
                filepath: filepath,
                status: 'downloading',
                progress: 0,
                downloaded: 0,
                total: 0,
                startTime: Date.now(),
                speed: 0
            };

            this.downloads.set(jobId, job);
            return this.downloadFile(job);
            
        } catch (error) {
            console.error('❌ Fehler in startDownload:', error);
            throw error; // Weiterwerfen für RouteManager
        }
    }

    downloadFile(job) {
        return new Promise((resolve, reject) => {
            const protocol = job.url.startsWith('https') ? https : http;
            const file = fs.createWriteStream(job.filepath);
            
            console.log(`🌐 Starte HTTP Request für: ${job.url}`);
            
            const request = protocol.get(job.url, (response) => {
                if (response.statusCode !== 200) {
                    const error = new Error(`HTTP ${response.statusCode}: ${response.statusMessage}`);
                    job.status = 'error';
                    job.error = error.message;
                    this.sendProgressUpdate(job);
                    reject(error);
                    return;
                }
                
                job.total = parseInt(response.headers['content-length']) || 0;
                console.log(`📊 Dateigröße: ${job.total} bytes`);
                
                response.on('data', (chunk) => {
                    job.downloaded += chunk.length;
                    job.progress = job.total ? (job.downloaded / job.total) * 100 : 0;
                    
                    const elapsed = (Date.now() - job.startTime) / 1000;
                    job.speed = elapsed > 0 ? job.downloaded / elapsed : 0;
                    
                    this.sendProgressUpdate(job);
                });
                
                response.pipe(file);
                
                file.on('finish', () => {
                    file.close();
                    job.status = 'completed';
                    job.progress = 100;
                    console.log(`✅ Download abgeschlossen: ${job.filename}`);
                    this.sendProgressUpdate(job);
                    resolve(job);
                });
                
            }).on('error', (err) => {
                console.error(`❌ Download Fehler: ${err.message}`);
                fs.unlink(job.filepath, () => {}); // Delete partial file
                job.status = 'error';
                job.error = err.message;
                this.sendProgressUpdate(job);
                reject(err);
            });
            
            // Timeout nach 30 Sekunden
            request.setTimeout(30000, () => {
                console.error('⏰ Download Timeout');
                request.destroy();
                job.status = 'error';
                job.error = 'Timeout nach 30 Sekunden';
                this.sendProgressUpdate(job);
                reject(new Error('Download Timeout'));
            });
        });
    }

    sendProgressUpdate(job) {
        this.webSocketManager.broadcast({
            type: 'download_progress',
            data: {
                id: job.id,
                url: job.url,
                filename: job.filename,
                status: job.status,
                progress: Math.round(job.progress * 100) / 100,
                downloaded: job.downloaded,
                total: job.total,
                speed: job.speed,
                eta: job.speed > 0 ? (job.total - job.downloaded) / job.speed : 0
            }
        });
    }

    getDownloadStatus(jobId) {
        return this.downloads.get(jobId);
    }

    cancelDownload(jobId) {
        const job = this.downloads.get(jobId);
        if (job) {
            job.status = 'cancelled';
            // In a real implementation, we would abort the HTTP request
            this.sendProgressUpdate(job);
            return true;
        }
        return false;
    }
}

module.exports = DownloadManager;