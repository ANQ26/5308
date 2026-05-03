class ChartManager {
  constructor() {
    this.charts = new Map();
    this.dataBuffers = new Map();
    this.maxDataPoints = CONFIG.charts.maxDataPoints;
  }

  init() {
    this.initPowerChart();
    this.initCarbonChart();
    this.initCarbonTrendChart();
    this.initCarbonDistributionChart();
  }

  initPowerChart() {
    const ctx = document.getElementById('powerChart');
    if (!ctx) return;

    const labels = this.generateTimeLabels(20);
    const data = Array(labels.length).fill(0);

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: '实时功率 (W)',
          data,
          borderColor: CONFIG.carbonIntensity.levels.moderate.color,
          backgroundColor: 'rgba(243, 156, 18, 0.1)',
          borderWidth: 2,
          fill: true,
          tension: 0.4,
          pointRadius: 0,
          pointHoverRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          intersect: false,
          mode: 'index'
        },
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: 'rgba(44, 62, 80, 0.95)',
            padding: 12,
            titleFont: { size: 13 },
            bodyFont: { size: 12 },
            callbacks: {
              label: (context) => `功率: ${formatPower(context.raw)}`
            }
          }
        },
        scales: {
          x: {
            grid: {
              display: false
            },
            ticks: {
              maxRotation: 0,
              maxTicksLimit: 8
            }
          },
          y: {
            beginAtZero: true,
            grid: {
              color: 'rgba(236, 240, 241, 0.5)'
            },
            ticks: {
              callback: (value) => formatPower(value)
            }
          }
        }
      }
    });

    this.charts.set('power', chart);
  }

  initCarbonChart() {
    const ctx = document.getElementById('carbonChart');
    if (!ctx) return;

    const labels = this.generateTimeLabels(24);
    const data = labels.map(() => 300 + Math.random() * 150);

    const chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: '碳强度 (g CO₂/kWh)',
          data,
          backgroundColor: data.map(value => {
            const level = getCarbonLevel(value);
            return level.color;
          }),
          borderRadius: 4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: 'rgba(44, 62, 80, 0.95)',
            padding: 12,
            callbacks: {
              label: (context) => {
                const level = getCarbonLevel(context.raw);
                return [
                  `碳强度: ${context.raw} g CO₂/kWh`,
                  `等级: ${level.label}`
                ];
              }
            }
          }
        },
        scales: {
          x: {
            grid: {
              display: false
            },
            ticks: {
              maxRotation: 0,
              maxTicksLimit: 8
            }
          },
          y: {
            beginAtZero: true,
            grid: {
              color: 'rgba(236, 240, 241, 0.5)'
            },
            ticks: {
              callback: (value) => `${value} g`
            }
          }
        }
      }
    });

    this.charts.set('carbon', chart);
  }

  initCarbonTrendChart() {
    const ctx = document.getElementById('carbonTrendChart');
    if (!ctx) return;

    const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const data = labels.map(() => 8 + Math.random() * 6);

    const chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: '碳排放量 (kg CO₂)',
          data,
          borderColor: CONFIG.carbonIntensity.levels.very_low.color,
          backgroundColor: 'rgba(46, 204, 113, 0.1)',
          borderWidth: 3,
          fill: true,
          tension: 0.4,
          pointRadius: 5,
          pointBackgroundColor: CONFIG.carbonIntensity.levels.very_low.color,
          pointBorderColor: '#fff',
          pointBorderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            display: false
          },
          tooltip: {
            backgroundColor: 'rgba(44, 62, 80, 0.95)',
            padding: 12,
            callbacks: {
              label: (context) => `碳排放: ${formatCO2(context.raw)}`
            }
          }
        },
        scales: {
          x: {
            grid: {
              display: false
            }
          },
          y: {
            beginAtZero: true,
            grid: {
              color: 'rgba(236, 240, 241, 0.5)'
            },
            ticks: {
              callback: (value) => formatCO2(value)
            }
          }
        }
      }
    });

    this.charts.set('carbonTrend', chart);
  }

  initCarbonDistributionChart() {
    const ctx = document.getElementById('carbonDistributionChart');
    if (!ctx) return;

    const data = generateMockDeviceBreakdown();

    const chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: data.map(d => d.name),
        datasets: [{
          data: data.map(d => d.percentage),
          backgroundColor: [
            '#e74c3c',
            '#f39c12',
            '#3498db',
            '#9b59b6',
            '#1abc9c',
            '#95a5a6'
          ],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '60%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              padding: 15,
              usePointStyle: true,
              pointStyle: 'circle'
            }
          },
          tooltip: {
            backgroundColor: 'rgba(44, 62, 80, 0.95)',
            padding: 12,
            callbacks: {
              label: (context) => {
                const item = data[context.dataIndex];
                return [
                  `${item.name}: ${item.percentage}%`,
                  `能耗: ${item.energy} kWh`,
                  `碳排放: ${formatCO2(item.co2)}`
                ];
              }
            }
          }
        }
      }
    });

    this.charts.set('carbonDistribution', chart);
  }

  updatePowerChart(value) {
    const chart = this.charts.get('power');
    if (!chart) return;

    chart.data.labels.push(formatTime(Date.now()));
    chart.data.datasets[0].data.push(value);

    if (chart.data.labels.length > this.maxDataPoints) {
      chart.data.labels.shift();
      chart.data.datasets[0].data.shift();
    }

    const currentColor = value > 2000 
      ? CONFIG.carbonIntensity.levels.high.color 
      : value > 1000 
        ? CONFIG.carbonIntensity.levels.moderate.color 
        : CONFIG.carbonIntensity.levels.low.color;

    chart.data.datasets[0].borderColor = currentColor;
    chart.data.datasets[0].backgroundColor = currentColor.replace(')', ', 0.1)').replace('rgb', 'rgba');

    chart.update('none');
  }

  updateCarbonChart(forecast) {
    const chart = this.charts.get('carbon');
    if (!chart || !forecast) return;

    chart.data.labels = forecast.map(f => f.from);
    chart.data.datasets[0].data = forecast.map(f => f.value);
    chart.data.datasets[0].backgroundColor = forecast.map(f => f.color);

    chart.update();
  }

  updateCarbonTrendChart(history) {
    const chart = this.charts.get('carbonTrend');
    if (!chart || !history) return;

    chart.data.labels = history.map(h => h.dayName);
    chart.data.datasets[0].data = history.map(h => h.co2);

    chart.update();
  }

  updateCarbonDistributionChart(breakdown) {
    const chart = this.charts.get('carbonDistribution');
    if (!chart || !breakdown) return;

    chart.data.labels = breakdown.map(d => d.name);
    chart.data.datasets[0].data = breakdown.map(d => d.percentage);

    chart.update();
  }

  generateTimeLabels(count) {
    const labels = [];
    const now = new Date();
    
    for (let i = count - 1; i >= 0; i--) {
      const time = new Date(now.getTime() - i * 3 * 60 * 1000);
      labels.push(formatTime(time));
    }
    
    return labels;
  }

  updateChart(chartId, updater) {
    const chart = this.charts.get(chartId);
    if (chart) {
      updater(chart);
      chart.update();
    }
  }

  getChart(chartId) {
    return this.charts.get(chartId);
  }

  destroy(chartId) {
    if (chartId) {
      const chart = this.charts.get(chartId);
      if (chart) {
        chart.destroy();
        this.charts.delete(chartId);
      }
    } else {
      this.charts.forEach(chart => chart.destroy());
      this.charts.clear();
    }
  }
}

const chartManager = new ChartManager();

function updateStatsUI(summary) {
  if (!summary) return;

  const totalPowerEl = document.getElementById('totalPower');
  const activeDevicesEl = document.getElementById('activeDevices');
  const totalEnergyEl = document.getElementById('totalEnergy');
  const totalCO2El = document.getElementById('totalCO2');

  if (totalPowerEl && summary.totalPower !== undefined) {
    totalPowerEl.textContent = Math.round(summary.totalPower);
  }

  if (activeDevicesEl && summary.activeDevices !== undefined) {
    activeDevicesEl.textContent = summary.activeDevices;
  }

  if (totalEnergyEl && summary.energyToday !== undefined) {
    totalEnergyEl.textContent = summary.energyToday.toFixed(2);
  }

  if (totalCO2El && summary.estimatedCO2 !== undefined) {
    totalCO2El.textContent = summary.estimatedCO2.toFixed(2);
  }
}

function updateCarbonIndicator(carbonData) {
  const carbonValueEl = document.getElementById('carbonValue');
  const carbonIndicatorEl = document.getElementById('carbonIndicator');

  if (carbonValueEl && carbonData) {
    carbonValueEl.textContent = carbonData.value;
  }

  if (carbonIndicatorEl && carbonData) {
    carbonIndicatorEl.style.backgroundColor = carbonData.color || 'rgba(255, 255, 255, 0.2)';
  }
}

function renderDeviceList(devices, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!devices || devices.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📱</div>
        <div class="empty-state-text">暂无设备数据</div>
      </div>
    `;
    return;
  }

  container.innerHTML = devices.map(device => `
    <div class="device-item" data-device-id="${device.id}">
      <div class="device-item-header">
        <div class="device-icon">${CONFIG.deviceIcons[device.type] || '📱'}</div>
        <div class="device-info">
          <h4>${device.name}</h4>
          <p>${CONFIG.roomNames[device.location] || device.location}</p>
        </div>
      </div>
      <div class="device-status">
        <span class="status-badge ${device.status}">
          ${device.status === 'on' ? '运行中' : '已关闭'}
        </span>
        <span class="power-text">${formatPower(device.powerConsumption)}</span>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.device-item').forEach(item => {
    item.addEventListener('click', () => {
      const deviceId = item.dataset.deviceId;
      const device = devices.find(d => d.id === deviceId);
      if (device) {
        showDeviceModal(device);
      }
    });
  });
}

function renderDevicesGrid(devices) {
  const container = document.getElementById('devicesGrid');
  if (!container) return;

  if (!devices || devices.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">💡</div>
        <div class="empty-state-text">暂无设备</div>
      </div>
    `;
    return;
  }

  container.innerHTML = devices.map(device => `
    <div class="device-card ${device.status} ${device.state?.ecoMode ? 'eco' : ''}" data-device-id="${device.id}">
      <div class="device-card-header">
        <div class="device-card-icon">${CONFIG.deviceIcons[device.type] || '📱'}</div>
        <div class="device-card-status">
          <span class="status-badge ${device.status}">
            ${device.status === 'on' ? '运行中' : '已关闭'}
          </span>
          ${device.state?.ecoMode ? '<span class="status-badge eco">节能</span>' : ''}
        </div>
      </div>
      <div class="device-card-name">${device.name}</div>
      <div class="device-card-location">${CONFIG.roomNames[device.location] || device.location}</div>
      <div class="device-card-info">
        <div class="info-item">
          <div class="info-label">功率</div>
          <div class="info-value">${formatPower(device.powerConsumption)}</div>
        </div>
        <div class="info-item">
          <div class="info-label">能耗</div>
          <div class="info-value">${formatEnergy(device.energyConsumed)}</div>
        </div>
      </div>
      <div class="device-card-controls">
        <button class="device-btn ${device.status === 'on' ? 'danger' : 'primary'}" data-action="toggle">
          ${device.status === 'on' ? '关闭' : '开启'}
        </button>
        <button class="device-btn secondary" data-action="detail">
          详情
        </button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.device-card').forEach(card => {
    const deviceId = card.dataset.deviceId;
    const device = devices.find(d => d.id === deviceId);

    card.querySelectorAll('[data-action="toggle"]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const action = device.status === 'on' ? 'turn_off' : 'turn_on';
        const result = await API.controlDevice(deviceId, { action });
        if (result.success) {
          Toast.success(`${device.name} 已${action === 'turn_on' ? '开启' : '关闭'}`);
          loadDevices();
        } else {
          Toast.error('操作失败');
        }
      });
    });

    card.querySelectorAll('[data-action="detail"]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        showDeviceModal(device);
      });
    });

    card.addEventListener('click', () => {
      showDeviceModal(device);
    });
  });
}

function renderScenesGrid(scenes) {
  const container = document.getElementById('scenesGrid');
  if (!container) return;

  if (!scenes || scenes.length === 0) {
    scenes = getDefaultScenes();
  }

  container.innerHTML = scenes.map(scene => `
    <div class="scene-card ${scene.active ? 'active' : ''}" data-scene-id="${scene.id}">
      <div class="scene-icon">${scene.icon || '🏠'}</div>
      <div class="scene-name">${scene.name}</div>
      <div class="scene-description">${scene.description || ''}</div>
      <div class="scene-devices">
        ${scene.devices ? scene.devices.slice(0, 3).map(d => 
          `<span class="scene-device-tag">${d}</span>`
        ).join('') : ''}
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.scene-card').forEach(card => {
    card.addEventListener('click', async () => {
      const sceneId = card.dataset.sceneId;
      const scene = scenes.find(s => s.id === sceneId);
      
      Toast.info(`正在激活 ${scene.name}...`);
      
      card.classList.add('active');
      
      setTimeout(() => {
        Toast.success(`${scene.name} 已激活`);
      }, 500);
    });
  });
}

function renderRecommendations(recommendations) {
  const container = document.getElementById('recommendationList');
  if (!container) return;

  if (!recommendations || recommendations.length === 0) {
    recommendations = generateMockRecommendations();
  }

  container.innerHTML = recommendations.map(rec => `
    <div class="recommendation-item ${rec.priority}-priority">
      <div class="recommendation-header">
        <span class="recommendation-title">${rec.title}</span>
        <span class="recommendation-priority ${rec.priority}">
          ${rec.priority === 'high' ? '高优先级' : rec.priority === 'medium' ? '中优先级' : '建议'}
        </span>
      </div>
      <div class="recommendation-description">${rec.description}</div>
      ${rec.savings ? `
        <div class="recommendation-savings">
          预计节省: ${formatCO2(rec.savings.kgCO2)} (${rec.savings.percentage}%)
        </div>
      ` : ''}
    </div>
  `).join('');
}

function renderCarbonBreakdown(breakdown) {
  const container = document.getElementById('carbonBreakdownBody');
  if (!container) return;

  if (!breakdown || breakdown.length === 0) {
    breakdown = generateMockDeviceBreakdown();
  }

  container.innerHTML = breakdown.map(device => `
    <tr>
      <td>
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 20px;">${device.icon}</span>
          ${device.name}
        </div>
      </td>
      <td>${device.type}</td>
      <td>${Math.round(Math.random() * 1000) / 10} 小时</td>
      <td>${device.energy} kWh</td>
      <td>${formatCO2(device.co2)}</td>
      <td>
        <div style="display: flex; align-items: center; gap: 10px;">
          <div class="progress-bar" style="width: 100px;">
            <div class="progress-fill" style="width: ${device.percentage}%;"></div>
          </div>
          <span>${device.percentage}%</span>
        </div>
      </td>
    </tr>
  `).join('');
}

function updateCarbonMetrics(data) {
  const totalEl = document.getElementById('carbonPeriodTotal');
  const comparedEl = document.getElementById('carbonCompared');
  const comparedUnitEl = document.getElementById('carbonComparedUnit');
  const savedEl = document.getElementById('carbonSaved');
  const treesEl = document.getElementById('treesEquivalent');

  if (totalEl && data?.totals?.co2 !== undefined) {
    totalEl.textContent = data.totals.co2.toFixed(1);
  }

  if (comparedEl) {
    const reduction = 15 + Math.random() * 10;
    comparedEl.textContent = `-${reduction.toFixed(1)}`;
    if (comparedUnitEl) comparedUnitEl.textContent = '%';
  }

  if (savedEl) {
    savedEl.textContent = (2.5 + Math.random() * 2).toFixed(1);
  }

  if (treesEl && data?.totals?.co2 !== undefined) {
    treesEl.textContent = calculateTreesEquivalent(data.totals.co2);
  }
}

function showDeviceModal(device) {
  const modal = document.getElementById('deviceModal');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');

  if (!modal || !modalTitle || !modalBody) return;

  modalTitle.textContent = `控制 - ${device.name}`;

  let controlsHTML = `
    <div class="device-control-group">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
        <span>当前状态</span>
        <span class="status-badge ${device.status}">
          ${device.status === 'on' ? '运行中' : '已关闭'}
        </span>
      </div>
    </div>
  `;

  if (device.type === 'light') {
    const brightness = device.state?.brightness ?? 100;
    controlsHTML += `
      <div class="device-control-group">
        <label>亮度 (${brightness}%)</label>
        <input type="range" class="control-slider" id="brightnessSlider" 
               min="0" max="100" value="${brightness}">
        <div class="control-value" id="brightnessValue">${brightness}%</div>
      </div>
    `;
  }

  if (device.type === 'air_conditioner') {
    const targetTemp = device.state?.targetTemp ?? 24;
    const mode = device.state?.mode ?? 'cool';
    controlsHTML += `
      <div class="device-control-group">
        <label>目标温度 (${targetTemp}°C)</label>
        <input type="range" class="control-slider" id="tempSlider" 
               min="16" max="30" value="${targetTemp}">
        <div class="control-value" id="tempValue">${targetTemp}°C</div>
      </div>
      <div class="device-control-group">
        <label>模式</label>
        <div style="display: flex; gap: 8px; flex-wrap: wrap;">
          <button class="device-btn ${mode === 'cool' ? 'primary' : 'secondary'}" data-mode="cool">制冷</button>
          <button class="device-btn ${mode === 'heat' ? 'primary' : 'secondary'}" data-mode="heat">制热</button>
          <button class="device-btn ${mode === 'dry' ? 'primary' : 'secondary'}" data-mode="dry">除湿</button>
          <button class="device-btn ${mode === 'fan' ? 'primary' : 'secondary'}" data-mode="fan">送风</button>
        </div>
      </div>
    `;
  }

  if (device.type === 'water_heater') {
    const targetTemp = device.state?.targetTemp ?? 50;
    controlsHTML += `
      <div class="device-control-group">
        <label>目标温度 (${targetTemp}°C)</label>
        <input type="range" class="control-slider" id="heaterTempSlider" 
               min="35" max="75" value="${targetTemp}">
        <div class="control-value" id="heaterTempValue">${targetTemp}°C</div>
      </div>
    `;
  }

  controlsHTML += `
    <div class="control-buttons">
      <button class="btn ${device.status === 'on' ? 'btn-danger' : 'btn-primary'}" id="toggleDeviceBtn">
        ${device.status === 'on' ? '关闭设备' : '开启设备'}
      </button>
      <button class="btn btn-secondary" id="closeModalBtn">关闭</button>
    </div>
  `;

  modalBody.innerHTML = controlsHTML;
  modal.classList.add('active');

  setupModalEventListeners(device);
}

function setupModalEventListeners(device) {
  const modal = document.getElementById('deviceModal');
  const modalClose = document.getElementById('modalClose');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const toggleDeviceBtn = document.getElementById('toggleDeviceBtn');

  const closeModal = () => {
    modal.classList.remove('active');
  };

  if (modalClose) {
    modalClose.addEventListener('click', closeModal);
  }

  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', closeModal);
  }

  modal.addEventListener('click', (e) => {
    if (e.target === modal) {
      closeModal();
    }
  });

  if (toggleDeviceBtn) {
    toggleDeviceBtn.addEventListener('click', async () => {
      const action = device.status === 'on' ? 'turn_off' : 'turn_on';
      const result = await API.controlDevice(device.id, { action });
      if (result.success) {
        Toast.success(`${device.name} 已${action === 'turn_on' ? '开启' : '关闭'}`);
        closeModal();
        loadDevices();
      } else {
        Toast.error('操作失败');
      }
    });
  }

  const brightnessSlider = document.getElementById('brightnessSlider');
  const brightnessValue = document.getElementById('brightnessValue');
  if (brightnessSlider && brightnessValue) {
    brightnessSlider.addEventListener('input', () => {
      brightnessValue.textContent = `${brightnessSlider.value}%`;
    });
    brightnessSlider.addEventListener('change', async () => {
      const result = await API.controlDevice(device.id, {
        action: 'set_brightness',
        parameters: { brightness: parseInt(brightnessSlider.value) }
      });
      if (result.success) {
        Toast.success('亮度已更新');
      }
    });
  }

  const tempSlider = document.getElementById('tempSlider');
  const tempValue = document.getElementById('tempValue');
  if (tempSlider && tempValue) {
    tempSlider.addEventListener('input', () => {
      tempValue.textContent = `${tempSlider.value}°C`;
    });
    tempSlider.addEventListener('change', async () => {
      const result = await API.controlDevice(device.id, {
        action: 'set_temperature',
        parameters: { temperature: parseInt(tempSlider.value) }
      });
      if (result.success) {
        Toast.success('温度已更新');
      }
    });
  }

  const heaterTempSlider = document.getElementById('heaterTempSlider');
  const heaterTempValue = document.getElementById('heaterTempValue');
  if (heaterTempSlider && heaterTempValue) {
    heaterTempSlider.addEventListener('input', () => {
      heaterTempValue.textContent = `${heaterTempSlider.value}°C`;
    });
    heaterTempSlider.addEventListener('change', async () => {
      const result = await API.controlDevice(device.id, {
        action: 'set_temperature',
        parameters: { temperature: parseInt(heaterTempSlider.value) }
      });
      if (result.success) {
        Toast.success('温度已更新');
      }
    });
  }

  const modeButtons = document.querySelectorAll('[data-mode]');
  modeButtons.forEach(btn => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.mode;
      const result = await API.controlDevice(device.id, {
        action: 'set_mode',
        parameters: { mode }
      });
      if (result.success) {
        modeButtons.forEach(b => b.classList.remove('primary'));
        btn.classList.add('primary');
        Toast.success('模式已更新');
      }
    });
  });
}

async function loadDevices() {
  const result = await API.getDevices();
  if (result.success) {
    const devices = result.data.devices;
    
    const previewDevices = devices.slice(0, 5);
    renderDeviceList(previewDevices, 'devicePreviewList');
    
    renderDevicesGrid(devices);
  }
}

async function loadSummary() {
  const result = await API.getSummary();
  if (result.success) {
    updateStatsUI(result.data.summary);
    
    if (result.data.summary.totalPower !== undefined) {
      chartManager.updatePowerChart(result.data.summary.totalPower);
    }
  }
}

async function loadCarbonData() {
  const [intensityResult, forecastResult] = await Promise.all([
    API.getCarbonIntensity(),
    API.getCarbonForecast()
  ]);

  if (intensityResult.success) {
    updateCarbonIndicator(intensityResult.data);
  }

  if (forecastResult.success) {
    chartManager.updateCarbonChart(forecastResult.data);
  }
}

async function loadScenes() {
  const result = await API.getScenes();
  if (result.success) {
    renderScenesGrid(result.data.scenes);
  }
}

async function loadRecommendations() {
  const result = await API.getCarbonProposal();
  if (result.success && result.data.proposals) {
    const recommendations = result.data.proposals.map(p => ({
      id: p.id,
      priority: p.priority,
      title: p.type === 'device_optimization' 
        ? `优化 ${p.deviceName || '设备'}` 
        : p.type === 'room_optimization'
          ? `${p.roomId || '房间'} 节能`
          : p.title || '优化建议',
      description: p.recommendations?.[0]?.description || '查看详情了解更多',
      savings: p.recommendations?.[0]?.estimatedSavings
    }));
    renderRecommendations(recommendations);
  } else {
    renderRecommendations(null);
  }
}

async function loadCarbonReport(period = 'day') {
  const [energyResult, breakdownResult] = await Promise.all([
    API.getEnergyConsumption(period),
    API.getDeviceEnergyBreakdown()
  ]);

  if (energyResult.success) {
    updateCarbonMetrics(energyResult.data);
    chartManager.updateCarbonTrendChart(generateMockCarbonHistory(7));
  }

  if (breakdownResult.success) {
    chartManager.updateCarbonDistributionChart(breakdownResult.data);
    renderCarbonBreakdown(breakdownResult.data);
  }
}
