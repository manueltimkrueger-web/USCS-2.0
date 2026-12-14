// modules/ConfigManager.js
const path = require('path');
const fs = require('fs');

class ConfigManager {
    constructor(configPath = path.join(__dirname, '..', 'config.json')) {
        this.configPath = configPath;
        this.defaultConfig = {
            server: {
                port: 8081,
                host: 'localhost'
            },
            paths: {
                data: './data',
                public: './public',
                downloads: './downloads'
            },
            features: {
                enableDownloads: false,
                maxFileSize: '2GB',
                allowedFormats: ['mp4', 'm3u8', 'webm', 'mkv']
            },
            security: {
                cors: true,
                allowedOrigins: ['*']
            }
        };
        this.config = this.loadConfig();
    }

    loadConfig() {
        try {
            if (fs.existsSync(this.configPath)) {
                const fileContent = fs.readFileSync(this.configPath, 'utf8');
                const userConfig = JSON.parse(fileContent);
                // Merge mit Default-Konfig
                return this.deepMerge(this.defaultConfig, userConfig);
            }
            // Falls keine Config existiert, erstelle sie
            this.saveConfig(this.defaultConfig);
            return this.defaultConfig;
        } catch (error) {
            console.error('Fehler beim Laden der Konfiguration:', error);
            return this.defaultConfig;
        }
    }

    saveConfig(newConfig) {
        try {
            const dir = path.dirname(this.configPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(this.configPath, JSON.stringify(newConfig, null, 2), 'utf8');
            this.config = newConfig;
            return true;
        } catch (error) {
            console.error('Fehler beim Speichern der Konfiguration:', error);
            return false;
        }
    }

    deepMerge(target, source) {
        const result = { ...target };
        for (const key in source) {
            if (source[key] instanceof Object && key in target) {
                result[key] = this.deepMerge(target[key], source[key]);
            } else {
                result[key] = source[key];
            }
        }
        return result;
    }

    get(key) {
        return key.split('.').reduce((obj, part) => obj && obj[part], this.config);
    }

    set(key, value) {
        const keys = key.split('.');
        const lastKey = keys.pop();
        const target = keys.reduce((obj, part) => obj[part] = obj[part] || {}, this.config);
        target[lastKey] = value;
        return this.saveConfig(this.config);
    }

    // Getter für häufig verwendete Konfigurationen
    get port() { return this.get('server.port'); }
    get host() { return this.get('server.host'); }
    get dataPath() { return this.get('paths.data'); }
    get publicPath() { return this.get('paths.public'); }
}

module.exports = ConfigManager;