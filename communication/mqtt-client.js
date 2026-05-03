const mqtt = require('mqtt');
const EventEmitter = require('events');

class MQTTClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.brokerUrl = options.brokerUrl || process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
    this.username = options.username || process.env.MQTT_USERNAME;
    this.password = options.password || process.env.MQTT_PASSWORD;
    this.clientId = options.clientId || `smart_home_${Date.now()}`;
    this.client = null;
    this.connected = false;
    this.subscribedTopics = new Set();
  }

  connect() {
    return new Promise((resolve, reject) => {
      const options = {
        clientId: this.clientId,
        clean: true,
        connectTimeout: 4000,
        reconnectPeriod: 1000
      };

      if (this.username && this.password) {
        options.username = this.username;
        options.password = this.password;
      }

      console.log(`Connecting to MQTT broker: ${this.brokerUrl}`);
      
      this.client = mqtt.connect(this.brokerUrl, options);

      this.client.on('connect', () => {
        this.connected = true;
        console.log('MQTT client connected successfully');
        this.emit('connected');
        resolve();
      });

      this.client.on('error', (error) => {
        console.error('MQTT connection error:', error);
        this.emit('error', error);
        if (!this.connected) {
          reject(error);
        }
      });

      this.client.on('close', () => {
        this.connected = false;
        console.log('MQTT connection closed');
        this.emit('disconnected');
      });

      this.client.on('reconnect', () => {
        console.log('MQTT client reconnecting...');
        this.emit('reconnecting');
      });

      this.client.on('offline', () => {
        this.connected = false;
        this.emit('offline');
      });

      this.client.on('message', (topic, message) => {
        try {
          const payload = JSON.parse(message.toString());
          this.emit('message', { topic, payload, raw: message });
          this.emit(`message:${topic}`, payload);
        } catch (error) {
          this.emit('message', { topic, payload: message.toString(), raw: message });
        }
      });
    });
  }

  disconnect() {
    return new Promise((resolve) => {
      if (this.client) {
        this.client.end(false, () => {
          this.connected = false;
          this.subscribedTopics.clear();
          console.log('MQTT client disconnected');
          this.emit('disconnected');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  subscribe(topic, options = {}) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        return reject(new Error('MQTT client not connected'));
      }

      this.client.subscribe(topic, options, (error, granted) => {
        if (error) {
          console.error(`Failed to subscribe to topic ${topic}:`, error);
          reject(error);
        } else {
          this.subscribedTopics.add(topic);
          console.log(`Subscribed to MQTT topic: ${topic}`);
          this.emit('subscribed', { topic, granted });
          resolve(granted);
        }
      });
    });
  }

  unsubscribe(topic) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        return reject(new Error('MQTT client not connected'));
      }

      this.client.unsubscribe(topic, (error) => {
        if (error) {
          console.error(`Failed to unsubscribe from topic ${topic}:`, error);
          reject(error);
        } else {
          this.subscribedTopics.delete(topic);
          console.log(`Unsubscribed from MQTT topic: ${topic}`);
          this.emit('unsubscribed', { topic });
          resolve();
        }
      });
    });
  }

  publish(topic, message, options = {}) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        return reject(new Error('MQTT client not connected'));
      }

      const payload = typeof message === 'object' ? JSON.stringify(message) : message;

      this.client.publish(topic, payload, options, (error) => {
        if (error) {
          console.error(`Failed to publish to topic ${topic}:`, error);
          reject(error);
        } else {
          this.emit('published', { topic, message });
          resolve();
        }
      });
    });
  }

  isConnected() {
    return this.connected;
  }

  getSubscribedTopics() {
    return Array.from(this.subscribedTopics);
  }
}

class EdgeMQTTClient extends MQTTClient {
  constructor(gatewayId, options = {}) {
    super({
      ...options,
      clientId: `edge_${gatewayId}_${Date.now()}`
    });
    this.gatewayId = gatewayId;
    this.topics = {
      deviceStatus: `smart_home/${gatewayId}/devices/status`,
      sensorData: `smart_home/${gatewayId}/sensors/data`,
      deviceCommand: `smart_home/${gatewayId}/devices/command`,
      carbonIntensity: `smart_home/${gatewayId}/carbon/intensity`,
      optimization: `smart_home/${gatewayId}/optimization`,
      heartbeat: `smart_home/${gatewayId}/heartbeat`,
      usageReport: `smart_home/${gatewayId}/usage/report`
    };
  }

  async initialize() {
    await this.connect();
    
    await this.subscribe(this.topics.deviceCommand);
    await this.subscribe(this.topics.optimization);
    await this.subscribe(this.topics.carbonIntensity);

    this.setupMessageHandlers();
  }

  setupMessageHandlers() {
    this.on(`message:${this.topics.deviceCommand}`, (payload) => {
      this.emit('device:command', payload);
    });

    this.on(`message:${this.topics.optimization}`, (payload) => {
      this.emit('optimization:received', payload);
    });

    this.on(`message:${this.topics.carbonIntensity}`, (payload) => {
      this.emit('carbon:updated', payload);
    });
  }

  async publishDeviceStatus(deviceStatus) {
    return this.publish(this.topics.deviceStatus, {
      gatewayId: this.gatewayId,
      timestamp: Date.now(),
      ...deviceStatus
    });
  }

  async publishSensorData(sensorData) {
    return this.publish(this.topics.sensorData, {
      gatewayId: this.gatewayId,
      timestamp: Date.now(),
      ...sensorData
    });
  }

  async publishHeartbeat(metrics) {
    return this.publish(this.topics.heartbeat, {
      gatewayId: this.gatewayId,
      timestamp: Date.now(),
      status: 'online',
      ...metrics
    });
  }

  async publishUsageReport(usageRecords) {
    return this.publish(this.topics.usageReport, {
      gatewayId: this.gatewayId,
      timestamp: Date.now(),
      records: usageRecords
    });
  }
}

class CloudMQTTClient extends MQTTClient {
  constructor(options = {}) {
    super({
      ...options,
      clientId: `cloud_${Date.now()}`
    });
    this.connectedGateways = new Map();
  }

  async initialize() {
    await this.connect();
    
    await this.subscribe('smart_home/+/devices/status');
    await this.subscribe('smart_home/+/sensors/data');
    await this.subscribe('smart_home/+/heartbeat');
    await this.subscribe('smart_home/+/usage/report');

    this.setupMessageHandlers();
  }

  setupMessageHandlers() {
    this.on('message', ({ topic, payload }) => {
      const topicParts = topic.split('/');
      if (topicParts.length >= 3) {
        const gatewayId = topicParts[1];
        const messageType = topicParts.slice(2).join('/');

        this.emit(`gateway:${messageType}`, {
          gatewayId,
          payload,
          topic
        });

        this.updateGatewayStatus(gatewayId);
      }
    });
  }

  updateGatewayStatus(gatewayId) {
    this.connectedGateways.set(gatewayId, {
      lastSeen: Date.now(),
      status: 'online'
    });
  }

  async sendDeviceCommand(gatewayId, command) {
    const topic = `smart_home/${gatewayId}/devices/command`;
    return this.publish(topic, {
      timestamp: Date.now(),
      ...command
    });
  }

  async sendOptimization(gatewayId, optimization) {
    const topic = `smart_home/${gatewayId}/optimization`;
    return this.publish(topic, {
      timestamp: Date.now(),
      ...optimization
    });
  }

  async sendCarbonIntensity(gatewayId, intensity) {
    const topic = `smart_home/${gatewayId}/carbon/intensity`;
    return this.publish(topic, {
      timestamp: Date.now(),
      ...intensity
    });
  }

  getConnectedGateways() {
    const now = Date.now();
    const gateways = [];
    
    this.connectedGateways.forEach((status, gatewayId) => {
      const isActive = (now - status.lastSeen) < 60000;
      gateways.push({
        gatewayId,
        lastSeen: status.lastSeen,
        status: isActive ? 'online' : 'offline'
      });
    });

    return gateways;
  }
}

module.exports = {
  MQTTClient,
  EdgeMQTTClient,
  CloudMQTTClient
};
