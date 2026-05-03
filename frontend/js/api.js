class APIClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.timeout = 10000;
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const config = {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...options.headers
      },
      ...options
    };

    if (options.body) {
      config.body = JSON.stringify(options.body);
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), this.timeout);
      
      const response = await fetch(url, {
        ...config,
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      return { success: true, data };
    } catch (error) {
      if (error.name === 'AbortError') {
        return { success: false, error: 'Request timeout', type: 'timeout' };
      }
      return { success: false, error: error.message, type: 'network' };
    }
  }

  get(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'GET' });
  }

  post(endpoint, body, options = {}) {
    return this.request(endpoint, { ...options, method: 'POST', body });
  }

  put(endpoint, body, options = {}) {
    return this.request(endpoint, { ...options, method: 'PUT', body });
  }

  delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }
}

const gatewayAPI = new APIClient(CONFIG.apiBaseUrl);
const simulatorAPI = new APIClient(CONFIG.simulatorUrl);
const nlpAPI = new APIClient(CONFIG.nlpUrl);
const aiAPI = new APIClient(CONFIG.aiUrl);
const cloudAPI = new APIClient(CONFIG.cloudUrl);

const API = {
  async getHealth() {
    return simulatorAPI.get('/api/v1/simulator/health');
  },

  async getSummary() {
    return simulatorAPI.get('/api/v1/simulator/summary');
  },

  async getDevices(filters = {}) {
    const params = new URLSearchParams();
    if (filters.type) params.append('type', filters.type);
    if (filters.room) params.append('room', filters.room);
    if (filters.status) params.append('status', filters.status);
    
    const queryString = params.toString();
    const endpoint = queryString 
      ? `/api/v1/simulator/devices?${queryString}`
      : '/api/v1/simulator/devices';
    
    return simulatorAPI.get(endpoint);
  },

  async getDevice(deviceId) {
    return simulatorAPI.get(`/api/v1/simulator/devices/${deviceId}`);
  },

  async controlDevice(deviceId, command) {
    return simulatorAPI.post(
      `/api/v1/simulator/devices/${deviceId}/command`,
      command
    );
  },

  async getSensors(filters = {}) {
    const params = new URLSearchParams();
    if (filters.type) params.append('type', filters.type);
    if (filters.room) params.append('room', filters.room);
    
    const queryString = params.toString();
    const endpoint = queryString 
      ? `/api/v1/simulator/sensors?${queryString}`
      : '/api/v1/simulator/sensors';
    
    return simulatorAPI.get(endpoint);
  },

  async getSensor(sensorId) {
    return simulatorAPI.get(`/api/v1/simulator/sensors/${sensorId}`);
  },

  async getRooms() {
    return simulatorAPI.get('/api/v1/simulator/rooms');
  },

  async getRoom(roomId) {
    return simulatorAPI.get(`/api/v1/simulator/rooms/${roomId}`);
  },

  async parseNLP(command, context = {}) {
    return nlpAPI.post('/api/v1/nlp/parse', {
      command,
      context
    });
  },

  async startConversation(userId) {
    return nlpAPI.post('/api/v1/nlp/conversation/start', { userId });
  },

  async sendConversationMessage(conversationId, message) {
    return nlpAPI.post(
      `/api/v1/nlp/conversation/${conversationId}/message`,
      { message }
    );
  },

  async getConversationHistory(conversationId, limit = 20) {
    return nlpAPI.get(`/api/v1/nlp/conversation/${conversationId}/history?limit=${limit}`);
  },

  async confirmAction(conversationId, confirmed) {
    return nlpAPI.post(
      `/api/v1/nlp/conversation/${conversationId}/confirm`,
      { confirmed }
    );
  },

  async getAIInference(command, context = {}) {
    return aiAPI.post('/api/v1/ai/infer/nlp', {
      command,
      context
    });
  },

  async getCarbonProposal(context = {}) {
    return aiAPI.post('/api/v1/ai/infer/proposal', context);
  },

  async getPersonalizedAdvice(userProfile = {}, context = {}) {
    return aiAPI.post('/api/v1/ai/infer/advice', {
      userProfile,
      context
    });
  },

  async getScenes() {
    try {
      const response = await gatewayAPI.get('/api/v1/automation/scenes');
      return response;
    } catch (error) {
      return {
        success: true,
        data: {
          scenes: getDefaultScenes(),
          count: getDefaultScenes().length
        }
      };
    }
  },

  async executeScene(sceneId, context = {}) {
    return gatewayAPI.post(
      `/api/v1/automation/scenes/${sceneId}/execute`,
      { context }
    );
  },

  async getCarbonIntensity() {
    try {
      const response = await cloudAPI.get('/api/v1/carbon/current');
      return response;
    } catch (error) {
      return {
        success: true,
        data: generateMockCarbonData()
      };
    }
  },

  async getCarbonForecast(periods = 24) {
    try {
      const response = await cloudAPI.get(`/api/v1/carbon/forecast?periods=${periods}`);
      return response;
    } catch (error) {
      return {
        success: true,
        data: generateMockCarbonForecast()
      };
    }
  },

  async getCarbonHistory(days = 7) {
    return {
      success: true,
      data: generateMockCarbonHistory(days)
    };
  },

  async getEnergyConsumption(period = 'day') {
    return {
      success: true,
      data: generateMockEnergyData(period)
    };
  },

  async getDeviceEnergyBreakdown() {
    return {
      success: true,
      data: generateMockDeviceBreakdown()
    };
  }
};

function getDefaultScenes() {
  return [
    {
      id: 'scene_home',
      name: '回家模式',
      type: 'presence',
      description: '打开主要照明，调节空调温度',
      icon: '🏠',
      active: false
    },
    {
      id: 'scene_away',
      name: '离家模式',
      type: 'presence',
      description: '关闭所有非必要设备，开启安防',
      icon: '🚪',
      active: false
    },
    {
      id: 'scene_sleep',
      name: '睡眠模式',
      type: 'sleep',
      description: '关闭主照明，降低空调温度',
      icon: '😴',
      active: false
    },
    {
      id: 'scene_movie',
      name: '影院模式',
      type: 'entertainment',
      description: '调暗灯光，关闭其他噪音设备',
      icon: '🎬',
      active: false
    },
    {
      id: 'scene_reading',
      name: '阅读模式',
      type: 'entertainment',
      description: '开启护眼照明，优化环境',
      icon: '📚',
      active: false
    },
    {
      id: 'scene_eco',
      name: '低碳模式',
      type: 'eco',
      description: '启用所有设备的节能模式',
      icon: '🌱',
      active: false
    }
  ];
}

function generateMockCarbonData() {
  const baseIntensity = 300 + Math.random() * 200;
  const level = getCarbonLevel(baseIntensity);
  
  return {
    value: Math.round(baseIntensity),
    level: level.key,
    label: level.label,
    color: level.color,
    unit: 'g CO₂/kWh',
    timestamp: Date.now(),
    forecast: generateMockCarbonForecast()
  };
}

function generateMockCarbonForecast(hours = 24) {
  const forecast = [];
  const now = new Date();
  
  for (let i = 0; i < hours; i++) {
    const time = new Date(now.getTime() + i * 60 * 60 * 1000);
    const hour = time.getHours();
    
    let baseValue;
    if (hour >= 7 && hour < 11) {
      baseValue = 450 + Math.random() * 100;
    } else if (hour >= 17 && hour < 22) {
      baseValue = 400 + Math.random() * 150;
    } else if (hour >= 22 || hour < 6) {
      baseValue = 200 + Math.random() * 100;
    } else {
      baseValue = 300 + Math.random() * 100;
    }
    
    const level = getCarbonLevel(baseValue);
    
    forecast.push({
      from: `${hour.toString().padStart(2, '0')}:00`,
      to: `${((hour + 1) % 24).toString().padStart(2, '0')}:00`,
      value: Math.round(baseValue),
      level: level.key,
      label: level.label,
      color: level.color
    });
  }
  
  return forecast;
}

function generateMockCarbonHistory(days = 7) {
  const history = [];
  const now = new Date();
  
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dayName = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
    
    const baseValue = 250 + Math.random() * 200;
    const weekendFactor = (date.getDay() === 0 || date.getDay() === 6) ? 1.2 : 1;
    
    history.push({
      date: date.toLocaleDateString('zh-CN'),
      dayName,
      value: Math.round(baseValue * weekendFactor),
      energy: Math.round((15 + Math.random() * 10) * 10) / 10,
      co2: Math.round(baseValue * weekendFactor * (15 + Math.random() * 10) / 1000 * 100) / 100
    });
  }
  
  return history;
}

function generateMockEnergyData(period = 'day') {
  const data = {
    labels: [],
    values: [],
    totals: {
      energy: 0,
      co2: 0
    }
  };
  
  if (period === 'day') {
    for (let i = 0; i < 24; i++) {
      data.labels.push(`${i.toString().padStart(2, '0')}:00`);
      let value;
      if (i >= 7 && i < 10) {
        value = 1.2 + Math.random() * 0.5;
      } else if (i >= 17 && i < 22) {
        value = 1.5 + Math.random() * 0.8;
      } else if (i >= 22 || i < 6) {
        value = 0.3 + Math.random() * 0.2;
      } else {
        value = 0.6 + Math.random() * 0.3;
      }
      data.values.push(Math.round(value * 100) / 100);
    }
  } else if (period === 'week') {
    const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    for (let i = 0; i < 7; i++) {
      data.labels.push(dayNames[i]);
      const isWeekend = i === 0 || i === 6;
      data.values.push(Math.round((isWeekend ? 18 : 12 + Math.random() * 5) * 100) / 100);
    }
  } else if (period === 'month') {
    for (let i = 1; i <= 30; i++) {
      data.labels.push(`${i}日`);
      data.values.push(Math.round((10 + Math.random() * 8) * 100) / 100);
    }
  }
  
  data.totals.energy = data.values.reduce((sum, v) => sum + v, 0);
  data.totals.co2 = Math.round(data.totals.energy * 350 / 1000 * 100) / 100;
  
  return data;
}

function generateMockDeviceBreakdown() {
  const devices = [
    { name: '空调', type: 'air_conditioner', icon: '❄️' },
    { name: '照明', type: 'light', icon: '💡' },
    { name: '热水器', type: 'water_heater', icon: '🚿' },
    { name: '冰箱', type: 'refrigerator', icon: '🧊' },
    { name: '洗衣机', type: 'washing_machine', icon: '🧺' },
    { name: '其他', type: 'other', icon: '📦' }
  ];
  
  const baseValues = [45, 20, 15, 10, 5, 5];
  
  return devices.map((device, index) => ({
    ...device,
    energy: Math.round((baseValues[index] + Math.random() * 5) * 10) / 10,
    percentage: baseValues[index],
    co2: Math.round(baseValues[index] * 0.4 * 100) / 100
  }));
}

function generateMockRecommendations() {
  return [
    {
      id: 'rec_1',
      priority: 'high',
      title: '当前碳强度较高',
      description: '建议关闭非必要的空调设备，或适当提高温度设定值',
      savings: { kgCO2: 1.2, percentage: 25 },
      devices: ['ac_living', 'ac_bedroom']
    },
    {
      id: 'rec_2',
      priority: 'medium',
      title: '客厅无人超过30分钟',
      description: '检测到客厅长时间无人，建议关闭照明和空调',
      savings: { kgCO2: 0.5, percentage: 10 },
      devices: ['light_living_1', 'ac_living']
    },
    {
      id: 'rec_3',
      priority: 'low',
      title: '夜间低碳时段提示',
      description: '今晚22:00至次日6:00是电网低碳时段，适合安排高能耗设备运行',
      savings: { kgCO2: 2.1, percentage: 35 },
      devices: ['washing_machine', 'water_heater']
    }
  ];
}
