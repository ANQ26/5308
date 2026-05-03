const CONFIG = {
  apiBaseUrl: 'http://localhost:8000',
  simulatorUrl: 'http://localhost:8002',
  nlpUrl: 'http://localhost:8003',
  aiUrl: 'http://localhost:8080',
  cloudUrl: 'http://localhost:3000',
  
  websocket: {
    gateway: 'ws://localhost:8000',
    simulator: 'ws://localhost:8002',
    nlp: 'ws://localhost:8003'
  },
  
  polling: {
    interval: 5000
  },
  
  charts: {
    maxDataPoints: 50,
    updateInterval: 3000
  },
  
  carbonIntensity: {
    levels: {
      very_low: { max: 200, color: '#2ecc71', label: '非常低' },
      low: { max: 300, color: '#27ae60', label: '低' },
      moderate: { max: 400, color: '#f39c12', label: '中等' },
      high: { max: 500, color: '#e67e22', label: '高' },
      very_high: { max: Infinity, color: '#e74c3c', label: '非常高' }
    }
  },
  
  deviceIcons: {
    light: '💡',
    air_conditioner: '❄️',
    refrigerator: '🧊',
    washing_machine: '🧺',
    water_heater: '🚿',
    tv: '📺',
    speaker: '🔊',
    humidifier: '💨',
    purifier: '🌬️',
    curtain: '🪟'
  },
  
  sceneIcons: {
    home: '🏠',
    away: '🚪',
    sleep: '😴',
    movie: '🎬',
    reading: '📚',
    party: '🎉'
  },
  
  roomNames: {
    living_room: '客厅',
    bedroom: '卧室',
    kitchen: '厨房',
    bathroom: '浴室',
    study: '书房',
    dining_room: '餐厅',
    balcony: '阳台'
  }
};

function getCarbonLevel(value) {
  const levels = CONFIG.carbonIntensity.levels;
  for (const [key, level] of Object.entries(levels)) {
    if (value <= level.max) {
      return { key, ...level };
    }
  }
  return { key: 'very_high', ...levels.very_high };
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatDate(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function formatDateTime(timestamp) {
  return `${formatDate(timestamp)} ${formatTime(timestamp)}`;
}

function formatEnergy(kwh) {
  if (kwh < 1) {
    return `${(kwh * 1000).toFixed(1)} Wh`;
  }
  return `${kwh.toFixed(2)} kWh`;
}

function formatCO2(kg) {
  if (kg < 1) {
    return `${(kg * 1000).toFixed(0)} g CO₂`;
  }
  return `${kg.toFixed(2)} kg CO₂`;
}

function formatPower(watts) {
  if (watts >= 1000) {
    return `${(watts / 1000).toFixed(2)} kW`;
  }
  return `${Math.round(watts)} W`;
}

function calculateTreesEquivalent(co2Kg) {
  const treesPerYear = 21.77;
  const co2PerTreePerYear = 25;
  
  return Math.round(co2Kg / co2PerTreePerYear);
}

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

function throttle(func, limit) {
  let inThrottle;
  return function(...args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

function generateId(prefix = '') {
  return `${prefix}${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function mergeDeep(target, ...sources) {
  if (!sources.length) return target;
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    for (const key in source) {
      if (isObject(source[key])) {
        if (!target[key]) Object.assign(target, { [key]: {} });
        mergeDeep(target[key], source[key]);
      } else {
        Object.assign(target, { [key]: source[key] });
      }
    }
  }

  return mergeDeep(target, ...sources);
}

function isObject(item) {
  return (item && typeof item === 'object' && !Array.isArray(item));
}

const Storage = {
  get(key, defaultValue = null) {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultValue;
    } catch (error) {
      console.error('Storage get error:', error);
      return defaultValue;
    }
  },
  
  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error('Storage set error:', error);
      return false;
    }
  },
  
  remove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (error) {
      console.error('Storage remove error:', error);
      return false;
    }
  },
  
  clear() {
    try {
      localStorage.clear();
      return true;
    } catch (error) {
      console.error('Storage clear error:', error);
      return false;
    }
  }
};

const Toast = {
  container: null,
  
  init() {
    this.container = document.createElement('div');
    this.container.className = 'toast-container';
    document.body.appendChild(this.container);
  },
  
  show(message, type = 'info', duration = 3000) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });
    
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => {
        toast.remove();
      }, 300);
    }, duration);
  },
  
  success(message) {
    this.show(message, 'success');
  },
  
  error(message) {
    this.show(message, 'error');
  },
  
  warning(message) {
    this.show(message, 'warning');
  },
  
  info(message) {
    this.show(message, 'info');
  }
};

document.addEventListener('DOMContentLoaded', () => {
  Toast.init();
});
