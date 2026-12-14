class Formatter {
    static formatTimestamp(timestamp) {
        try {
            const date = new Date(timestamp);
            return date.toLocaleTimeString('de-DE') + ' ' + date.toLocaleDateString('de-DE');
        } catch (e) {
            return timestamp;
        }
    }

    static truncateUrl(url, maxLength = 50) {
        if (!url) return '';
        if (url.length <= maxLength) return url;
        return url.substring(0, maxLength - 3) + '...';
    }

    static formatMetadataKey(key) {
        const keyMap = {
            'resolution': 'Auflösung',
            'aspectRatio': 'Seitenverhältnis',
            'duration': 'Dauer',
            'size': 'Größe',
            'bitrate': 'Bitrate',
            'container': 'Container',
            'codec': 'Codec',
            'fps': 'Bildrate (FPS)'
        };
        return keyMap[key] || key;
    }

    static formatFileSize(bytes) {
        if (!bytes || bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
}