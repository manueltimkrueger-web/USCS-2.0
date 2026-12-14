class StatsManager {
    constructor() {
        this.statsElement = $('#stats');
    }

    async load() {
        try {
            const data = await $.get('/stats');
            this.display(data);
        } catch (error) {
            this.statsElement.html('');
        }
    }

    display(data) {
        this.statsElement.html(`
            <div style="background: #333; padding: 10px; border-radius: 5px; margin: 10px 0;">
                <strong>📊 Server Statistik:</strong><br>
                URLs gesammelt: ${data.total_urls}<br>
                Laufzeit: ${Math.round(data.server_uptime / 60)} Minuten<br>
                Version: ${data.version}
            </div>
        `);
    }

    startAutoRefresh(interval = 30000) {
        setInterval(() => this.load(), interval);
    }
}