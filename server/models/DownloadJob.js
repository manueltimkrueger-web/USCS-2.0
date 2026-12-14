// models/DownloadJob.js
class DownloadJob {
    constructor(videoUrl) {
        this.id = Date.now() + Math.random().toString(36).substr(2, 9);
        this.videoUrl = videoUrl;
        this.status = 'queued'; // queued, downloading, completed, error
        this.progress = 0;
        this.startTime = null;
        this.endTime = null;
        this.error = null;
    }
    
    start() {
        this.status = 'downloading';
        this.startTime = new Date();
    }
    
    complete() {
        this.status = 'completed';
        this.progress = 100;
        this.endTime = new Date();
    }
    
    fail(error) {
        this.status = 'error';
        this.error = error;
        this.endTime = new Date();
    }
    
    updateProgress(progress) {
        this.progress = Math.min(100, Math.max(0, progress));
    }
}

module.exports = DownloadJob;