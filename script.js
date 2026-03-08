const socket = io();

// Map Initialization
const map = L.map('map').setView([0, 0], 2);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors'
}).addTo(map);

// Keep track of markers by socket ID
const markers = {};
let myId = null;
let hasCentered = false;
let myManualMarker = null; // Track the user's own manually placed marker
let isManualMode = false;

// Custom Marker Icon functionality
const createCustomIcon = (isMe) => {
    return L.divIcon({
        className: `custom-user-marker ${isMe ? 'me' : ''}`,
        html: `<div class="marker-pulse"></div><div class="marker-pin"></div>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20]
    });
};

// --- Socket Events ---
socket.on('connect', () => {
    console.log('Connected to server');
    myId = socket.id;
    document.body.classList.add('connected');
    document.getElementById('connection-status').textContent = 'Live';
});

socket.on('disconnect', () => {
    console.log('Disconnected from server');
    document.body.classList.remove('connected');
    document.getElementById('connection-status').textContent = 'Connecting...';
});

socket.on('receive-location', (data) => {
    const { id, latitude, longitude, accuracy } = data;

    // If we're in manual mode, never override our own marker from server broadcast
    if (id === myId && isManualMode) return;

    const isMe = id === myId;

    if (markers[id]) {
        // Update existing marker position
        markers[id].setLatLng([latitude, longitude]);
        if (markers[id].accuracyCircle) {
            markers[id].accuracyCircle.setLatLng([latitude, longitude]);
            markers[id].accuracyCircle.setRadius(accuracy);
        }
    } else {
        // Create new marker
        markers[id] = L.marker([latitude, longitude], {
            icon: createCustomIcon(isMe)
        }).addTo(map);
        
        // Create accuracy circle
        markers[id].accuracyCircle = L.circle([latitude, longitude], {
            radius: accuracy,
            color: isMe ? '#ec4899' : '#3b82f6',
            fillColor: isMe ? '#ec4899' : '#3b82f6',
            fillOpacity: 0.1,
            weight: 1
        }).addTo(map);

        if (!isMe) {
            markers[id].bindTooltip(`User ${id.substring(0, 4)}`, { permanent: false, direction: 'top' });
        } else {
            markers[id].bindTooltip(`You`, { permanent: false, direction: 'top' });
        }
    }

    // Only auto-center on my own first location update
    if (isMe && !hasCentered) {
        map.setView([latitude, longitude], 15);
        hasCentered = true;
    }
});

socket.on('user-disconnected', (id) => {
    if (markers[id]) {
        map.removeLayer(markers[id]);
        if (markers[id].accuracyCircle) map.removeLayer(markers[id].accuracyCircle);
        delete markers[id];
    }
});

// --- Manual Location Placement ---
// Show a tooltip on the map to guide user
const manualBtn = document.getElementById('manual-location-btn');

manualBtn.addEventListener('click', () => {
    isManualMode = true;
    manualBtn.textContent = '📍 Click on the map to place your pin';
    manualBtn.classList.add('active');
    map.getContainer().style.cursor = 'crosshair';
});

map.on('click', (e) => {
    if (!isManualMode) return;

    const { lat, lng } = e.latlng;

    // Emit with accuracy=0 to indicate manual placement
    socket.emit('send-location', { latitude: lat, longitude: lng, accuracy: 10 });

    // Reset cursor and button
    map.getContainer().style.cursor = '';
    isManualMode = false;
    manualBtn.textContent = '📍 Set My Location';
    manualBtn.classList.remove('active');

    // Center map on chosen point
    map.setView([lat, lng], 15);
    hasCentered = true;
});

// --- Automatic Geolocation (attempts first, user can override) ---
let watchId = null;

function startTracking() {
    if (!navigator.geolocation) {
        alert('Geolocation is not supported by your browser. Please use "Set My Location" to place yourself manually.');
        return;
    }

    navigator.geolocation.getCurrentPosition(
        (position) => {
            const { latitude, longitude, accuracy } = position.coords;
            console.log(`Got location: ${latitude}, ${longitude} (accuracy: ${accuracy}m)`);

            socket.emit('send-location', { latitude, longitude, accuracy });

            if (!hasCentered) {
                map.setView([latitude, longitude], accuracy > 10000 ? 7 : 14);
                hasCentered = true;
            }

            // Only set up the continuous watcher if reasonably accurate (< 50km)
            if (accuracy < 50000) {
                watchId = navigator.geolocation.watchPosition(
                    (pos) => {
                        if (isManualMode) return;
                        socket.emit('send-location', {
                            latitude: pos.coords.latitude,
                            longitude: pos.coords.longitude,
                            accuracy: pos.coords.accuracy
                        });
                    },
                    () => {}, // Silently ignore watch errors
                    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
                );
            }
        },
        (error) => {
            console.warn(`Geolocation error (${error.code}): ${error.message}`);
            // Guide user to manually place themselves
            document.getElementById('connection-status').textContent = 'Set location manually';
            showToast('Could not detect location automatically. Click "Set My Location" to place yourself on the map.');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

function showToast(message) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 6000);
}

startTracking();
