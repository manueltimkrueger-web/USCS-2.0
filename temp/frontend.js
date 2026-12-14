So, lass mal noch die Infos klären, die agezeigt werden sollten:

Auflösung (Resolution)
Seitenverhältnis (Aspect Ratio)
Bildrate (Frame Rate, FPS)	
Codec (Encoding)
Bitrate
Bitratentyp
Farbtiefe
Farb-Sampling
Farbraum	
HDR-Metadaten	
Scan-Art	
Untertitel
Container (mp4, u3u8, mkv ...)

Und für Audio

Codec (Encoding)	
Bitrate
Kanalanzahl
Abtastrate 
Abtasttiefe
Sprache

$(document).ready(function() {
    let ws;
    let reconnectAttempts = 0;
    const maxReconnectAttempts = 5;
    
    function connectWebSocket() {
        try {
            ws = new WebSocket('ws://localhost:8081');
            
            ws.onopen = function() {
                console.log('✅ WebSocket verbunden');
                $('#status').text('✅ Mit USC-Server verbunden').addClass('connected');
                reconnectAttempts = 0;
                loadExistingUrls();
            };
            
            ws.onmessage = function(event) {
                const message = JSON.parse(event.data);
                console.log('📨 WebSocket Nachricht:', message);
                
                if (message.type === 'new_url') {
                    addTableRow(message.data);
                } else if (message.type === 'connected') {
                    console.log('Server:', message.message);
                }
            };
            
            ws.onclose = function(event) {
                console.log('🔌 WebSocket geschlossen:', event.code, event.reason);
                if (reconnectAttempts < maxReconnectAttempts) {
                    reconnectAttempts++;
                    const delay = Math.min(1000 * reconnectAttempts, 5000);
                    $('#status').text(`❌ Verbindung verloren - Neuer Versuch in ${delay/1000}s... (${reconnectAttempts}/${maxReconnectAttempts})`).removeClass('connected');
                    setTimeout(connectWebSocket, delay);
                } else {
                    $('#status').text('❌ Verbindung fehlgeschlagen - Bitte Seite neu laden').removeClass('connected');
                }
            };
            
            ws.onerror = function(error) {
                console.log('❌ WebSocket Fehler:', error);
                $('#status').text('❌ Verbindungsfehler').removeClass('connected');
            };
            
        } catch (error) {
            console.log('❌ WebSocket Verbindungsfehler:', error);
            $('#status').text('❌ Verbindungsfehler').removeClass('connected');
        }
    }
    
    function loadExistingUrls() {
        $.get('/list')
            .done(function(csvData) {
                const lines = csvData.split('\n').slice(1).filter(line => line.trim());
                console.log(`📊 Lade ${lines.length} vorhandene URLs`);
                lines.forEach(line => {
                    const data = parseCSVLine(line);
                    if (data) {
                        addTableRow({
                            timestamp: data[0],
                            url: data[1],
                            info: data[2],
                            page: data[3],
                            source: data[4],
                            status: data[5]
                        });
                    }
                });
            })
            .fail(function(error) {
                console.log('Keine vorhandenen URLs gefunden oder Fehler:', error);
            });
    }
    
    function parseCSVLine(line) {
        try {
            const regex = /"((?:[^"]|"")*)"/g;
            const values = [];
            let match;
            while ((match = regex.exec(line)) !== null) {
                values.push(match[1].replace(/""/g, '"'));
            }
            return values.length >= 6 ? values : null;
        } catch (error) {
            console.log('CSV Parse Fehler:', error);
            return null;
        }
    }
    
    function addTableRow(urlData) {
        const row = $('<tr>').addClass('new-url');
        row.append($('<td>').text(formatTimestamp(urlData.timestamp)));
        row.append($('<td>').addClass('url').text(urlData.url));
        row.append($('<td>').text(urlData.info));
        row.append($('<td>').addClass('page').text(urlData.page));
        row.append($('<td>').addClass('source').text(urlData.source));
        row.append($('<td>').addClass('status').text(urlData.status));
        
        const actions = $('<td>').addClass('actions');
        actions.append(
            $('<button>').addClass('btn-download').text('📥 Download').click(function() {
                startDownload(urlData.url);
            })
        );
        actions.append(
            $('<button>').addClass('btn-copy').text('📋 Kopieren').click(function() {
                navigator.clipboard.writeText(urlData.url);
                $(this).text('✅ Kopiert!').prop('disabled', true);
                setTimeout(() => {
                    $(this).text('📋 Kopieren').prop('disabled', false);
                }, 2000);
            })
        );
        row.append(actions);
        
        $('#urlTable tbody').prepend(row);
        
        // Animation
        setTimeout(() => row.removeClass('new-url'), 1000);
    }
    
    function startDownload(url) {
        $.post('/download', { url: url })
            .done(function(response) {
                console.log('Download gestartet:', response);
                showNotification('Download gestartet: ' + url);
            })
            .fail(function() {
                showNotification('❌ Download-Endpunkt noch nicht implementiert');
            });
    }
    
    function formatTimestamp(timestamp) {
        return new Date(timestamp).toLocaleTimeString('de-DE');
    }
    
    function showNotification(message) {
        const notification = $('<div>').addClass('notification').text(message);
        $('body').append(notification);
        setTimeout(() => notification.fadeOut(() => notification.remove()), 3000);
    }
    
    // Start WebSocket connection
    connectWebSocket();
});