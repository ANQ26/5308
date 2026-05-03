class WebSocketManager extends EventTarget {
  constructor() {
    super();
    this.connections = new Map();
    this.reconnectAttempts = new Map();
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 2000;
  }

  connect(name, url) {
    return new Promise((resolve, reject) => {
      try {
        const ws = new WebSocket(url);
        
        ws.onopen = () => {
          console.log(`WebSocket connected: ${name}`);
          this.connections.set(name, ws);
          this.reconnectAttempts.set(name, 0);
          this.emit('connected', { name, url });
          resolve(ws);
        };

        ws.onclose = (event) => {
          console.log(`WebSocket closed: ${name}`, event.code);
          this.connections.delete(name);
          this.emit('disconnected', { name, code: event.code });
          
          if (!event.wasClean) {
            this.attemptReconnect(name, url);
          }
        };

        ws.onerror = (error) => {
          console.error(`WebSocket error: ${name}`, error);
          this.emit('error', { name, error });
          reject(error);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            this.emit('message', { name, data });
            this.emit(`message:${name}`, data);
          } catch (error) {
            console.error('WebSocket message parse error:', error);
          }
        };
      } catch (error) {
        reject(error);
      }
    });
  }

  async attemptReconnect(name, url) {
    const attempts = this.reconnectAttempts.get(name) || 0;
    
    if (attempts >= this.maxReconnectAttempts) {
      console.log(`Max reconnect attempts reached for: ${name}`);
      this.emit('reconnect_failed', { name, maxAttempts: this.maxReconnectAttempts });
      return;
    }

    this.reconnectAttempts.set(name, attempts + 1);
    console.log(`Attempting to reconnect: ${name} (attempt ${attempts + 1})`);

    setTimeout(() => {
      this.connect(name, url).catch(() => {
        this.attemptReconnect(name, url);
      });
    }, this.reconnectDelay * (attempts + 1));
  }

  disconnect(name) {
    const ws = this.connections.get(name);
    if (ws) {
      ws.close();
      this.connections.delete(name);
    }
  }

  send(name, data) {
    const ws = this.connections.get(name);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
      return true;
    }
    console.warn(`WebSocket ${name} not connected, message not sent`);
    return false;
  }

  isConnected(name) {
    const ws = this.connections.get(name);
    return ws && ws.readyState === WebSocket.OPEN;
  }

  emit(eventName, data) {
    const event = new CustomEvent(eventName, { detail: data });
    this.dispatchEvent(event);
  }

  on(eventName, callback) {
    this.addEventListener(eventName, (event) => callback(event.detail));
  }
}

const wsManager = new WebSocketManager();

class DataStream {
  constructor() {
    this.subscribers = new Map();
    this.dataBuffers = new Map();
    this.maxBufferSize = 100;
  }

  subscribe(channel, callback) {
    if (!this.subscribers.has(channel)) {
      this.subscribers.set(channel, new Set());
    }
    this.subscribers.get(channel).add(callback);
    return () => this.unsubscribe(channel, callback);
  }

  unsubscribe(channel, callback) {
    if (this.subscribers.has(channel)) {
      this.subscribers.get(channel).delete(callback);
    }
  }

  publish(channel, data) {
    this.addToBuffer(channel, data);
    
    if (this.subscribers.has(channel)) {
      this.subscribers.get(channel).forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error(`Subscriber error for channel ${channel}:`, error);
        }
      });
    }
  }

  addToBuffer(channel, data) {
    if (!this.dataBuffers.has(channel)) {
      this.dataBuffers.set(channel, []);
    }
    
    const buffer = this.dataBuffers.get(channel);
    buffer.push({
      data,
      timestamp: Date.now()
    });
    
    while (buffer.length > this.maxBufferSize) {
      buffer.shift();
    }
  }

  getBuffer(channel, limit = 50) {
    const buffer = this.dataBuffers.get(channel) || [];
    return buffer.slice(-limit);
  }

  getLatest(channel) {
    const buffer = this.dataBuffers.get(channel);
    if (buffer && buffer.length > 0) {
      return buffer[buffer.length - 1].data;
    }
    return null;
  }
}

const dataStream = new DataStream();

wsManager.on('connected', ({ name }) => {
  dataStream.publish('system:connection', { name, status: 'connected' });
  updateConnectionStatus(true);
});

wsManager.on('disconnected', ({ name }) => {
  dataStream.publish('system:connection', { name, status: 'disconnected' });
  
  const allConnected = Array.from(wsManager.connections.values()).some(
    ws => ws.readyState === WebSocket.OPEN
  );
  updateConnectionStatus(allConnected);
});

wsManager.on('message:simulator', (data) => {
  if (data.type === 'sensor_reading') {
    dataStream.publish(`sensor:${data.data.sensorType}`, data.data);
    dataStream.publish('sensors:update', data.data);
  } else if (data.type === 'device_updated') {
    dataStream.publish(`device:${data.data.id}`, data.data);
    dataStream.publish('devices:update', data.data);
  } else if (data.type === 'motion_detected') {
    dataStream.publish('motion:detected', data.data);
  }
});

function updateConnectionStatus(connected) {
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  
  if (statusDot && statusText) {
    if (connected) {
      statusDot.className = 'status-dot connected';
      statusText.textContent = '已连接';
    } else {
      statusDot.className = 'status-dot disconnected';
      statusText.textContent = '已断开';
    }
  }
}

async function initWebSocketConnections() {
  try {
    await wsManager.connect('simulator', CONFIG.websocket.simulator);
    
    setTimeout(() => {
      if (wsManager.isConnected('simulator')) {
        wsManager.send('simulator', { type: 'subscribe', channel: 'devices' });
        wsManager.send('simulator', { type: 'subscribe', channel: 'sensors' });
      }
    }, 500);
    
  } catch (error) {
    console.warn('WebSocket connection failed, will retry:', error.message);
  }
}
