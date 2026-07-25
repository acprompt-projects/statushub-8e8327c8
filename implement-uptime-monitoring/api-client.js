class ApiClient {
  constructor(baseUrl = 'http://localhost:3000', apiKey = '') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.apiKey = apiKey;
  }

  async _request(method, path, body = null) {
    const url = `${this.baseUrl}${path}`;
    const headers = { 'Content-Type': 'application/json' };
    if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;
    const opts = { method, headers, timeout: 5000 };
    if (body) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text().catch(() => '')}`);
    const text = await res.text();
    return text ? JSON.parse(text) : {};
  }

  getServices() {
    return this._request('GET', '/api/services');
  }

  getService(id) {
    return this._request('GET', `/api/services/${id}`);
  }

  createIncident(incident) {
    return this._request('POST', '/api/incidents', incident);
  }

  submitCheckResult(serviceId, result) {
    return this._request('POST', `/api/services/${serviceId}/checks`, {
      up: result.up,
      responseTime: result.responseTime,
      statusCode: result.statusCode || null,
      error: result.error,
      timestamp: new Date(result.timestamp).toISOString()
    });
  }

  getIncidents(params = {}) {
    const qs = new URLSearchParams(params).toString();
    return this._request('GET', `/api/incidents${qs ? '?' + qs : ''}`);
  }

  updateIncident(id, updates) {
    return this._request('PATCH', `/api/incidents/${id}`, updates);
  }
}

module.exports = ApiClient;