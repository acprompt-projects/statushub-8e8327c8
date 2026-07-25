const http = require('http');
const https = require('https');
const net = require('net');
const { URL } = require('url');
const ApiClient = require('./api-client');

class MonitorEngine {
  constructor(config = {}) {
    this.api = new ApiClient(config.apiBaseUrl, config.apiKey);
    this.pollIntervalMs = config.pollIntervalMs || 15000;
    this.timeoutMs = config.timeoutMs || 5000;
    this.retries = config.retries || 2;
    this.services = new Map();
    this.results = new Map();
    this.timers = [];
    this.running = false;
    this.onIncident = config.onIncident || null;
  }

  async start() {
    if (this.running) return;
    this.running = true;
    await this._loadServices();
    this._schedulePoll();
    console.log(`[monitor] started – polling ${this.services.size} service(s) every ${this.pollIntervalMs}ms`);
  }

  stop() {
    this.running = false;
    this.timers.forEach(clearInterval);
    this.timers = [];
    console.log('[monitor] stopped');
  }

  async _loadServices() {
    try {
      const services = await this.api.getServices();
      services.forEach(s => this.services.set(s.id, s));
    } catch (err) {
      console.error('[monitor] failed to load services, starting empty:', err.message);
    }
  }

  _schedulePoll() {
    const timer = setInterval(() => this._pollAll(), this.pollIntervalMs);
    this.timers.push(timer);
    this._pollAll();
  }

  async _pollAll() {
    for (const [id, svc] of this.services) {
      try {
        const result = await this._checkWithRetry(svc);
        this._recordResult(id, result);
        await this._handleStateChange(id, svc, result);
      } catch (err) {
        const result = { up: false, responseTime: null, error: err.message, timestamp: Date.now() };
        this._recordResult(id, result);
        await this._handleStateChange(id, svc, result);
      }
    }
  }

  async _checkWithRetry(svc) {
    let lastErr;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const result = await this._performCheck(svc);
        if (result.up) return result;
        lastErr = result.error;
      } catch (err) {
        lastErr = err.message;
      }
    }
    return { up: false, responseTime: null, error: lastErr || 'max retries exceeded', timestamp: Date.now() };
  }

  _performCheck(svc) {
    if (svc.checkType === 'tcp') return this._checkTcp(svc);
    return this._checkHttp(svc);
  }

  _checkHttp(svc) {
    return new Promise(resolve => {
      const start = Date.now();
      const parsed = new URL(svc.endpoint);
      const mod = parsed.protocol === 'https:' ? https : http;
      const opts = {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: 'GET',
        timeout: this.timeoutMs,
        headers: { 'User-Agent': 'StatusHub-Monitor/1.0' }
      };
      const req = mod.request(opts, res => {
        const responseTime = Date.now() - start;
        const up = res.statusCode >= 200 && res.statusCode < 400;
        res.resume();
        resolve({ up, statusCode: res.statusCode, responseTime, timestamp: Date.now(), error: up ? null : `HTTP ${res.statusCode}` });
      });
      req.on('error', err => resolve({ up: false, responseTime: Date.now() - start, error: err.message, timestamp: Date.now() }));
      req.on('timeout', () => { req.destroy(); resolve({ up: false, responseTime: Date.now() - start, error: 'timeout', timestamp: Date.now() }); });
      req.end();
    });
  }

  _checkTcp(svc) {
    return new Promise(resolve => {
      const start = Date.now();
      const parsed = new URL(svc.endpoint);
      const socket = net.createConnection({ host: parsed.hostname, port: parseInt(parsed.port) || 80 }, () => {
        const responseTime = Date.now() - start;
        socket.destroy();
        resolve({ up: true, responseTime, timestamp: Date.now(), error: null });
      });
      socket.setTimeout(this.timeoutMs, () => { socket.destroy(); resolve({ up: false, responseTime: Date.now() - start, error: 'timeout', timestamp: Date.now() }); });
      socket.on('error', err => { socket.destroy(); resolve({ up: false, responseTime: Date.now() - start, error: err.message, timestamp: Date.now() }); });
    });
  }

  _recordResult(serviceId, result) {
    if (!this.results.has(serviceId)) this.results.set(serviceId, []);
    const history = this.results.get(serviceId);
    history.push(result);
    if (history.length > 2880) history.splice(0, history.length - 2880);
  }

  getUptime(serviceId, windowMs = 86400000) {
    const history = this.results.get(serviceId) || [];
    const cutoff = Date.now() - windowMs;
    const window = history.filter(r => r.timestamp >= cutoff);
    if (window.length === 0) return null;
    const ups = window.filter(r => r.up).length;
    return (ups / window.length) * 100;
  }

  getAvgResponseTime(serviceId, windowMs = 86400000) {
    const history = this.results.get(serviceId) || [];
    const cutoff = Date.now() - windowMs;
    const window = history.filter(r => r.timestamp >= cutoff && r.responseTime != null);
    if (window.length === 0) return null;
    const total = window.reduce((sum, r) => sum + r.responseTime, 0);
    return total / window.length;
  }

  async _handleStateChange(serviceId, svc, result) {
    const history = this.results.get(serviceId) || [];
    const prev = history.length >= 2 ? history[history.length - 2] : null;
    const wasUp = prev ? prev.up : true;
    const isUp = result.up;
    if (!isUp && wasUp) {
      const incident = {
        serviceId,
        title: `${svc.name} is down`,
        status: 'open',
        impact: 'major',
        body: result.error || 'Service unreachable',
        startedAt: new Date().toISOString()
      };
      try {
        const created = await this.api.createIncident(incident);
        if (this.onIncident) this.onIncident(created);
        console.log(`[monitor] incident created: ${incident.title}`);
      } catch (err) {
        console.error('[monitor] failed to create incident:', err.message);
      }
    }
    if (isUp && !wasUp) {
      console.log(`[monitor] ${svc.name} recovered`);
    }
    try {
      await this.api.submitCheckResult(serviceId, result);
    } catch (_) {}
  }

  addService(svc) {
    this.services.set(svc.id, svc);
  }

  removeService(serviceId) {
    this.services.delete(serviceId);
    this.results.delete(serviceId);
  }
}

module.exports = MonitorEngine;