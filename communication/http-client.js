const axios = require('axios');
const EventEmitter = require('events');

class HTTPClient extends EventEmitter {
  constructor(baseURL, options = {}) {
    super();
    this.baseURL = baseURL;
    this.timeout = options.timeout || 30000;
    this.retries = options.retries || 3;
    this.retryDelay = options.retryDelay || 1000;
    
    this.client = axios.create({
      baseURL: this.baseURL,
      timeout: this.timeout,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      }
    });

    this.setupInterceptors();
  }

  setupInterceptors() {
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        const config = error.config;
        
        if (!config || !this.shouldRetry(error)) {
          return Promise.reject(error);
        }

        config._retryCount = config._retryCount || 0;
        
        if (config._retryCount >= this.retries) {
          this.emit('error', { type: 'request_failed', error, config });
          return Promise.reject(error);
        }

        config._retryCount++;
        
        this.emit('retry', {
          attempt: config._retryCount,
          maxRetries: this.retries,
          error: error.message
        });

        await this.delay(this.retryDelay * config._retryCount);
        
        return this.client(config);
      }
    );
  }

  shouldRetry(error) {
    if (!error.response) {
      return true;
    }

    const status = error.response.status;
    return status >= 500 || status === 429 || status === 408;
  }

  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async get(url, options = {}) {
    try {
      const response = await this.client.get(url, options);
      this.emit('success', { method: 'GET', url, status: response.status });
      return response.data;
    } catch (error) {
      this.emit('failure', { method: 'GET', url, error: error.message });
      throw error;
    }
  }

  async post(url, data, options = {}) {
    try {
      const response = await this.client.post(url, data, options);
      this.emit('success', { method: 'POST', url, status: response.status });
      return response.data;
    } catch (error) {
      this.emit('failure', { method: 'POST', url, error: error.message });
      throw error;
    }
  }

  async put(url, data, options = {}) {
    try {
      const response = await this.client.put(url, data, options);
      this.emit('success', { method: 'PUT', url, status: response.status });
      return response.data;
    } catch (error) {
      this.emit('failure', { method: 'PUT', url, error: error.message });
      throw error;
    }
  }

  async delete(url, options = {}) {
    try {
      const response = await this.client.delete(url, options);
      this.emit('success', { method: 'DELETE', url, status: response.status });
      return response.data;
    } catch (error) {
      this.emit('failure', { method: 'DELETE', url, error: error.message });
      throw error;
    }
  }

  async patch(url, data, options = {}) {
    try {
      const response = await this.client.patch(url, data, options);
      this.emit('success', { method: 'PATCH', url, status: response.status });
      return response.data;
    } catch (error) {
      this.emit('failure', { method: 'PATCH', url, error: error.message });
      throw error;
    }
  }
}

class EdgeCloudClient extends HTTPClient {
  constructor(cloudURL, options = {}) {
    super(cloudURL, options);
    this.gatewayId = options.gatewayId;
  }

  async registerGateway(metadata = {}) {
    return this.post('/api/v1/gateway/register', {
      gatewayId: this.gatewayId,
      metadata
    });
  }

  async sendHeartbeat(devices, metrics = {}) {
    return this.put(`/api/v1/gateway/${this.gatewayId}/heartbeat`, {
      devices,
      metrics,
      timestamp: Date.now()
    });
  }

  async getCurrentCarbonIntensity() {
    return this.get('/api/v1/carbon/current');
  }

  async getCarbonForecast(periods = 24) {
    return this.get(`/api/v1/carbon/forecast?periods=${periods}`);
  }

  async getLowCarbonWindow(duration = 60) {
    return this.get(`/api/v1/carbon/low-window?duration=${duration}`);
  }

  async sendUsageReport(records) {
    return this.post('/api/v1/behavior/record', {
      gatewayId: this.gatewayId,
      records,
      timestamp: Date.now()
    });
  }

  async getPersonalizedSuggestions() {
    return this.get('/api/v1/behavior/suggestions');
  }

  async getOptimizationRecommendations(context) {
    return this.post('/api/v1/optimization/run', {
      gatewayId: this.gatewayId,
      ...context
    });
  }

  async acceptOptimization(optimizationId) {
    return this.post(`/api/v1/optimization/${optimizationId}/accept`);
  }

  async rejectOptimization(optimizationId) {
    return this.post(`/api/v1/optimization/${optimizationId}/reject`);
  }

  async getUserPreferences() {
    return this.get('/api/v1/preferences');
  }

  async updateUserPreferences(preferences) {
    return this.put('/api/v1/preferences', preferences);
  }
}

class CloudEdgeClient extends HTTPClient {
  constructor(edgeURL, options = {}) {
    super(edgeURL, options);
  }

  async getHealth() {
    return this.get('/api/v1/health');
  }

  async getAllDevices() {
    return this.get('/api/v1/devices');
  }

  async getDevice(deviceId) {
    return this.get(`/api/v1/devices/${deviceId}`);
  }

  async controlDevice(deviceId, command) {
    return this.post(`/api/v1/devices/${deviceId}/control`, command);
  }

  async getAllSensors() {
    return this.get('/api/v1/sensors');
  }

  async getSensorHistory(sensorId, limit = 50) {
    return this.get(`/api/v1/sensors/${sensorId}/history?limit=${limit}`);
  }

  async getPowerConsumption() {
    return this.get('/api/v1/power/consumption');
  }

  async getRoomStatus(roomId) {
    return this.get(`/api/v1/room/${roomId}/status`);
  }

  async getAutomationRules() {
    return this.get('/api/v1/rules');
  }

  async createAutomationRule(rule) {
    return this.post('/api/v1/rules', rule);
  }

  async deleteAutomationRule(ruleId) {
    return this.delete(`/api/v1/rules/${ruleId}`);
  }

  async toggleAutomationRule(ruleId, enabled) {
    return this.put(`/api/v1/rules/${ruleId}/toggle`, { enabled });
  }
}

class AIClient extends HTTPClient {
  constructor(aiURL, options = {}) {
    super(aiURL, options);
  }

  async getHealth() {
    return this.get('/api/v1/ai/health');
  }

  async inferNLP(command, context = {}) {
    return this.post('/api/v1/ai/infer/nlp', {
      command,
      context
    });
  }

  async generateOptimizationProposal(context) {
    return this.post('/api/v1/ai/infer/proposal', context);
  }

  async generatePersonalizedAdvice(userProfile, context = {}) {
    return this.post('/api/v1/ai/infer/advice', {
      userProfile,
      context
    });
  }

  async updateContext(key, data) {
    return this.post('/api/v1/ai/context/update', {
      key,
      data
    });
  }

  async getContext(key) {
    return this.get(`/api/v1/ai/context/${key}`);
  }

  async getStats() {
    return this.get('/api/v1/ai/stats');
  }
}

module.exports = {
  HTTPClient,
  EdgeCloudClient,
  CloudEdgeClient,
  AIClient
};
