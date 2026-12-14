// models/VideoUrl.js
class VideoUrl {
    constructor(data) {
        this.timestamp = data.timestamp || new Date().toISOString();
        this.url = data.url;
        this.info = data.info || '';
        this.page = data.page || '';
        this.source = data.source || '';
        this.status = data.status || 'open';
        this.metadata = data.metadata || {};
    }
    
    toCSVLine() {
        const values = [
            this.timestamp,
            this.url,
            this.info,
            this.page, 
            this.source,
            this.status,
            JSON.stringify(this.metadata)
        ].map(v => `"${String(v).replace(/"/g, '""')}"`);
        
        return values.join(",") + "\n";
    }
    
    static fromCSVLine(csvLine) {
        const regex = /"((?:[^"]|"")*)"/g;
        const values = [];
        let match;
        
        while ((match = regex.exec(csvLine)) !== null) {
            values.push(match[1].replace(/""/g, '"'));
        }
        
        return new VideoUrl({
            timestamp: values[0],
            url: values[1],
            info: values[2],
            page: values[3],
            source: values[4],
            status: values[5],
            metadata: values[6] ? JSON.parse(values[6]) : {}
        });
    }
}

module.exports = VideoUrl;