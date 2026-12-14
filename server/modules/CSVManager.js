// modules/CSVManager.js
const fs = require('fs');
const path = require('path');
const VideoUrl = require('../models/VideoUrl');

class CSVManager {
    constructor(dataDir = path.join(__dirname, '..', 'data')) {
        this.dataDir = dataDir;
        this.csvFile = path.join(dataDir, 'urls.csv');
        this.ensureCSVExists();
    }
    
    ensureCSVExists() {
        if (!fs.existsSync(this.dataDir)) {
            fs.mkdirSync(this.dataDir, { recursive: true });
        }
        
        if (!fs.existsSync(this.csvFile)) {
            const header = "timestamp,url,info,page,source,status,metadata\n";
            fs.writeFileSync(this.csvFile, header, 'utf8');
        }
    }
    
    appendVideoUrl(videoUrl) {
        const csvLine = videoUrl.toCSVLine();
        fs.appendFileSync(this.csvFile, csvLine, 'utf8');
        return videoUrl;
    }
    
    getAllVideoUrls() {
        try {
            const csvContent = fs.readFileSync(this.csvFile, 'utf8');
            const lines = csvContent.split('\n').slice(1).filter(line => line.trim());
            
            return lines.map(line => VideoUrl.fromCSVLine(line));
        } catch (error) {
            console.error('Fehler beim Lesen der CSV:', error);
            return [];
        }
    }
    
    getVideoUrlsByStatus(status) {
        const allUrls = this.getAllVideoUrls();
        return allUrls.filter(url => url.status === status);
    }
    
    // Für spätere Erweiterungen: Update und Delete
    updateVideoUrl(updatedUrl) {
        const allUrls = this.getAllVideoUrls();
        const index = allUrls.findIndex(url => url.url === updatedUrl.url && url.timestamp === updatedUrl.timestamp);
        
        if (index !== -1) {
            allUrls[index] = updatedUrl;
            this.saveAllVideoUrls(allUrls);
            return true;
        }
        return false;
    }
    
    saveAllVideoUrls(videoUrls) {
        const header = "timestamp,url,info,page,source,status,metadata\n";
        const content = videoUrls.map(url => url.toCSVLine()).join('');
        fs.writeFileSync(this.csvFile, header + content, 'utf8');
    }

    updateVideoUrlByTimestamp(url, timestamp, updatedVideoUrl) {
        const allUrls = this.getAllVideoUrls();
        const index = allUrls.findIndex(u => u.url === url && u.timestamp === timestamp);
        if (index !== -1) {
            allUrls[index] = updatedVideoUrl;
            this.saveAllVideoUrls(allUrls);
            return true;
        }
        return false;
    }
}

module.exports = CSVManager;