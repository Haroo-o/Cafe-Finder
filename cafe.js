class CafeFinder {
    constructor() {
        this.map = null;
        this.userLocation = null;
        this.cafes = [];
        this.markers = [];
        this.routingControl = null;
        
        this.initializeMap();
        this.setupEventListeners();
    }
    
    initializeMap() {
        const defaultLocation = { lat: 30.7333, lng: 76.7794 };
        this.map = L.map('map').setView([defaultLocation.lat, defaultLocation.lng], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '© OpenStreetMap contributors'
        }).addTo(this.map);

        this.routingControl = L.Routing.control({
            waypoints: [],
            routeWhileDragging: true,
            show: true,
            collapsible: true,
            geocoder: L.Control.Geocoder && L.Control.Geocoder.nominatim ? L.Control.Geocoder.nominatim() : null,
            router: L.Routing.osrmv1({ serviceUrl: 'https://router.project-osrm.org/route/v1' })
        }).addTo(this.map);
    }
    
    setupEventListeners() {
        const searchBtn = document.getElementById('searchBtn');
        const currentLocationBtn = document.getElementById('currentLocationBtn');
        const locationInput = document.getElementById('locationInput');
        
        searchBtn.addEventListener('click', () => this.searchLocation());
        currentLocationBtn.addEventListener('click', () => this.getCurrentLocation());
        
        locationInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.searchLocation();
            }
        });
    }
    
    async getCurrentLocation() {
        if (!navigator.geolocation) {
            this.showError('Geolocation is not supported by this browser.');
            return;
        }
        
        this.showLoading('Getting your location...');
        
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                this.userLocation = {
                    lat: position.coords.latitude,
                    lng: position.coords.longitude
                };
                this.map.setView([this.userLocation.lat, this.userLocation.lng], 15);
                
                // Reverse geocode with Nominatim
                try {
                    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${this.userLocation.lat}&lon=${this.userLocation.lng}`);
                    const data = await res.json();
                    const displayName = data && data.display_name;
                    if (displayName) {
                        document.getElementById('locationInput').value = displayName;
                    }
                } catch (_) {}

                // Search cafes near current location
                this.showResultsPanel();
                await this.searchCafesNearLocation(this.userLocation);
            },
            (error) => {
                this.showError('Error getting your location: ' + error.message);
            }
        );
    }
    
    async searchLocation() {
        const locationInput = document.getElementById('locationInput').value.trim();
        if (!locationInput) {
            this.showError('Please enter a location or use current location.');
            return;
        }
        this.showLoading('Searching location...');
        
        try {
            const result = await this.geocodeLocation(locationInput);
            if (!result) {
                this.showError('Location not found. Please try a different location.');
                return;
            }
            const location = { lat: parseFloat(result.lat), lng: parseFloat(result.lon) };
            this.map.setView([location.lat, location.lng], 15);

            // Show results and search cafes near the searched location
            this.showResultsPanel();
            await this.searchCafesNearLocation(location);
        } catch (error) {
            this.showError('Error searching for location: ' + error.message);
        }
    }
    
    async geocodeLocation(address) {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Geocoding failed');
        const arr = await res.json();
        return arr && arr.length ? arr[0] : null;
    }

    async searchCafesNearLocation(location) {
        try {
            this.showLoading('Searching for cafes...');
            const radiusMeters = 2000;
            const overpassQuery = `[
                out: json
            ];(
                nwr["amenity"="cafe"](around:${radiusMeters},${location.lat},${location.lng});
            );out center 60;`;
            const res = await fetch('https://overpass-api.de/api/interpreter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
                body: new URLSearchParams({ data: overpassQuery })
            });
            if (!res.ok) throw new Error('Overpass request failed');
            const data = await res.json();
            const elements = Array.isArray(data.elements) ? data.elements : [];
            this.cafes = elements.map((el) => {
                const tags = el.tags || {};
                const coord = el.type === 'node'
                    ? { lat: el.lat, lng: el.lon }
                    : (el.center ? { lat: el.center.lat, lng: el.center.lon } : null);
                return {
                    id: `${el.type}/${el.id}`,
                    name: tags.name || 'Cafe',
                    rating: 0,
                    user_ratings_total: 0,
                    vicinity: this.formatAddress(tags),
                    geometry: { location: coord }
                };
            }).filter(c => c.geometry.location);

            this.displayCafes();
            this.addMarkersToMap();
        } catch (e) {
            this.showError('No cafes found in this area. Try a different location.');
        }
    }

    formatAddress(tags) {
        const parts = [
            tags['addr:housenumber'],
            tags['addr:street'],
            tags['addr:neighbourhood'] || tags['addr:suburb'],
            tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
            tags['addr:state'],
            tags['addr:postcode']
        ].filter(Boolean);
        return parts.length ? parts.join(', ') : (tags['addr:full'] || 'Address unavailable');
    }

    displayCafes() {
        const cafeList = document.getElementById('cafeList');
        if (!this.cafes || this.cafes.length === 0) {
            cafeList.innerHTML = '<p class="placeholder">No cafes found in this area.</p>';
            return;
        }
        cafeList.innerHTML = '';
        this.cafes.forEach((cafe, index) => {
            const cafeCard = this.createCafeCard(cafe, index);
            cafeList.appendChild(cafeCard);
        });
    }

    createCafeCard(cafe, index) {
        const card = document.createElement('div');
        card.className = 'cafe-card';
        card.onclick = () => this.selectCafe(index);

        const rating = cafe.rating || 0;
        const stars = '★'.repeat(Math.floor(rating)) + '☆'.repeat(5 - Math.floor(rating));

        card.innerHTML = `
            <div class="cafe-name">
                <i class="fas fa-coffee"></i>
                ${cafe.name}
            </div>
            <div class="cafe-rating">
                <span class="stars">${stars}</span>
                <span class="rating-text">
                    <i class="fas fa-star"></i>
                    ${rating.toFixed(1)} (${cafe.user_ratings_total || 0} reviews)
                </span>
            </div>
            <div class="cafe-address">
                <i class="fas fa-map-marker-alt"></i>
                ${cafe.vicinity}
            </div>
        `;
        return card;
    }

    addMarkersToMap() {
        this.markers.forEach(marker => marker.remove());
        this.markers = [];
        this.cafes.forEach((cafe, index) => {
            const { lat, lng } = cafe.geometry.location;
            const icon = L.icon({
                iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(`
                    <svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                        <circle cx="12" cy="12" r="10" fill="#667eea" stroke="white" stroke-width="2" />
                        <text x="12" y="16" text-anchor="middle" fill="white" font-size="12" font-weight="bold">☕</text>
                    </svg>
                `),
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
            const marker = L.marker([lat, lng], { title: cafe.name, icon }).addTo(this.map);
            marker.on('click', () => this.selectCafe(index));
            this.markers.push(marker);
        });
    }

    async selectCafe(index) {
        const cafe = this.cafes[index];
        this.map.setView([cafe.geometry.location.lat, cafe.geometry.location.lng], 16);
        document.querySelectorAll('.cafe-card').forEach(card => { card.style.borderColor = '#e0e0e0'; });
        const selected = document.querySelectorAll('.cafe-card')[index];
        if (selected) selected.style.borderColor = '#667eea';

        const popupHtml = `
            <div style="padding: 10px;">
                <h3 style="margin: 0 0 10px 0; color: #333;">${cafe.name}</h3>
                <p style="margin: 0; color: #666;">${cafe.vicinity}</p>
            </div>
        `;
        this.markers[index].bindPopup(popupHtml).openPopup();

        if (this.userLocation) {
            this.routingControl.setWaypoints([
                L.latLng(this.userLocation.lat, this.userLocation.lng),
                L.latLng(cafe.geometry.location.lat, cafe.geometry.location.lng)
            ]);
        }
    }
    
    addDestinationMarker(location, title) {
        // Remove existing destination markers
        this.markers = this.markers.filter(m => {
            if (m.options && m.options._isDestination) {
                m.remove();
                return false;
            }
            return true;
        });

        const icon = L.icon({
            iconUrl: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(`
                <svg width="28" height="28" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                    <circle cx="12" cy="12" r="10" fill="#667eea" stroke="white" stroke-width="2" />
                    <text x="12" y="16" text-anchor="middle" fill="white" font-size="12" font-weight="bold">🎯</text>
                </svg>
            `),
            iconSize: [28, 28],
            iconAnchor: [14, 14]
        });
        const marker = L.marker([location.lat, location.lng], { title: title || 'Destination', icon, _isDestination: true }).addTo(this.map);
        marker.bindPopup(`<strong>${title || 'Destination'}</strong>`);
        this.markers.push(marker);
        return marker;
    }
    
    showResultsPanel() {
        const mainContent = document.querySelector('.main-content');
        const resultsContainer = document.querySelector('.results-container');
        if (mainContent && resultsContainer) {
            mainContent.classList.remove('full-map');
            resultsContainer.classList.remove('hidden');
            setTimeout(() => { this.map.invalidateSize(); }, 200);
        }
    }
    
    showLoading(message) {
        const cafeList = document.getElementById('cafeList');
        cafeList.innerHTML = `
            <div class="loading">
                <i class="fas fa-spinner fa-spin"></i><br>
                ${message}
            </div>
        `;
    }
    
    showError(message) {
        const cafeList = document.getElementById('cafeList');
        cafeList.innerHTML = `
            <div class="error">
                <i class="fas fa-exclamation-triangle"></i><br>
                ${message}
            </div>
        `;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    new CafeFinder();
});


