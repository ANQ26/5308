const { MQTTClient, EdgeMQTTClient, CloudMQTTClient } = require('./mqtt-client');
const { HTTPClient, EdgeCloudClient, CloudEdgeClient, AIClient } = require('./http-client');

class CommunicationManager {
  constructor(options = {}) {
    this.mqttEnabled = options.mqttEnabled !== false;
    this.httpEnabled = options.httpEnabled !== false;
    
    this.mqttClient = null;
    this.httpClient = null;
    
    this.options = options;
  }

  async initialize() {
    const initializations = [];

    if (this.mqttEnabled) {
      initializations.push(this.initializeMQTT());
    }

    if (this.httpEnabled) {
      this.initializeHTTP();
    }

    await Promise.all(initializations);
    
    console.log('Communication manager initialized');
    return this;
  }

  async initializeMQTT() {
    const { mqttType, gatewayId, ...mqttOptions } = this.options.mqtt || {};
    
    if (mqttType === 'edge') {
      this.mqttClient = new EdgeMQTTClient(gatewayId, mqttOptions);
    } else if (mqttType === 'cloud') {
      this.mqttClient = new CloudMQTTClient(mqttOptions);
    } else {
      this.mqttClient = new MQTTClient(mqttOptions);
    }

    await this.mqttClient.initialize();
    
    console.log('MQTT client initialized');
    return this.mqttClient;
  }

  initializeHTTP() {
    const { httpType, baseURL, gatewayId, ...httpOptions } = this.options.http || {};
    
    if (httpType === 'edge-cloud') {
      this.httpClient = new EdgeCloudClient(baseURL, { gatewayId, ...httpOptions });
    } else if (httpType === 'cloud-edge') {
      this.httpClient = new CloudEdgeClient(baseURL, httpOptions);
    } else if (httpType === 'ai') {
      this.httpClient = new AIClient(baseURL, httpOptions);
    } else {
      this.httpClient = new HTTPClient(baseURL, httpOptions);
    }

    console.log('HTTP client initialized');
    return this.httpClient;
  }

  getMQTTClient() {
    return this.mqttClient;
  }

  getHTTPClient() {
    return this.httpClient;
  }

  async disconnect() {
    if (this.mqttClient) {
      await this.mqttClient.disconnect();
    }
    console.log('Communication manager disconnected');
  }

  isMQTTConnected() {
    return this.mqttClient?.isConnected() || false;
  }
}

module.exports = {
  CommunicationManager,
  MQTTClient,
  EdgeMQTTClient,
  CloudMQTTClient,
  HTTPClient,
  EdgeCloudClient,
  CloudEdgeClient,
  AIClient
};
