class Parser {
    static parseCSVLine(line) {
        try {
            const regex = /"((?:[^"]|"")*)"/g;
            const values = [];
            let match;
            while ((match = regex.exec(line)) !== null) {
                values.push(match[1].replace(/""/g, '"'));
            }
            return values;
        } catch (error) {
            console.log('CSV Parse Fehler:', error);
            return null;
        }
    }

    static parseInfoToMetadata(info) {
        if (!info || !info.includes('|')) return {};
        
        try {
            const parts = info.split('|').map(part => part.trim());
            const metadata = {};
            
            if (parts[0]) {
                const resolutionMatch = parts[0].match(/(\d+)x(\d+)/);
                if (resolutionMatch) {
                    metadata.resolution = `${resolutionMatch[1]}x${resolutionMatch[2]}`;
                }
                
                const aspectMatch = parts[0].match(/\(([^)]+)\)/);
                if (aspectMatch) {
                    metadata.aspectRatio = aspectMatch[1];
                }
            }
            
            if (parts[1]) metadata.duration = parts[1];
            if (parts[2]) metadata.size = parts[2];
            if (parts[3]) metadata.bitrate = parts[3];
            if (parts[4]) metadata.container = parts[4];
            
            return metadata;
        } catch (e) {
            console.log('Info Parse Fehler:', e);
            return {};
        }
    }

    static parseMetadata(metadataString) {
        try {
            // Prüfe ob es bereits ein Objekt ist
            if (typeof metadataString === 'object' && metadataString !== null) {
                return metadataString;
            }
            
            // Prüfe ob es ein String ist der JSON sein könnte
            if (typeof metadataString === 'string' && metadataString.trim() !== '') {
                return metadataString !== '{}' ? JSON.parse(metadataString) : {};
            }
            
            // Fallback: Leeres Objekt
            return {};
        } catch (e) {
            console.log('Metadaten Parse Fehler:', e, 'Input:', metadataString);
            return {};
        }
    }
}