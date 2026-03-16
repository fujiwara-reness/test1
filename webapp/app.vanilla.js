// App Logic

let map;
let markers = [];
let allProperties = []; // Current session properties
const STORAGE_KEY_KNOWN_IDS = 'reins_known_ids';
const STORAGE_KEY_GEO_CACHE = 'reins_geo_cache'; // Cache address -> lat,lng to save API calls

// Initialize Map
function initMap() {
    map = new google.maps.Map(document.getElementById("map"), {
        center: { lat: 35.6895, lng: 139.6917 }, // Tokyo default
        zoom: 11,
    });
}

// LocalStorage Helpers
function getKnownIds() {
    const stored = localStorage.getItem(STORAGE_KEY_KNOWN_IDS);
    return stored ? new Set(JSON.parse(stored)) : new Set();
}

function saveShowIds(newIdsArray) {
    const current = getKnownIds();
    newIdsArray.forEach(id => current.add(id));
    localStorage.setItem(STORAGE_KEY_KNOWN_IDS, JSON.stringify(Array.from(current)));
}

function getGeoCache() {
    const stored = localStorage.getItem(STORAGE_KEY_GEO_CACHE);
    return stored ? JSON.parse(stored) : {};
}

function saveGeoCache(cache) {
    localStorage.setItem(STORAGE_KEY_GEO_CACHE, JSON.stringify(cache));
}

// Geocoding with Cache
const geocoder = new google.maps.Geocoder();
const geoCache = getGeoCache();

async function getLocation(address) {
    if (geoCache[address]) {
        return geoCache[address];
    }

    // Rate limit sleep (simple)
    await new Promise(r => setTimeout(r, 600)); // Google Maps query limit buffer

    return new Promise((resolve, reject) => {
        geocoder.geocode({ 'address': address }, function (results, status) {
            if (status === 'OK') {
                const location = results[0].geometry.location;
                const coords = { lat: location.lat(), lng: location.lng() };

                // Save to cache
                geoCache[address] = coords;
                saveGeoCache(geoCache);

                resolve(coords);
            } else {
                console.warn('Geocode was not successful for the following reason: ' + status);
                resolve(null);
            }
        });
    });
}

// File Handling
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');

dropZone.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));

dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));

dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) {
        handleFile(e.dataTransfer.files[0]);
    }
});

function handleFile(file) {
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const data = JSON.parse(e.target.result);
            processData(data);
        } catch (err) {
            alert('JSONファイルの読み込みに失敗しました。');
            console.error(err);
        }
    };
    reader.readAsText(file);
}

// Main Data Processing
async function processData(properties) {
    const statusMsg = document.getElementById('status-msg');
    statusMsg.innerText = `${properties.length}件のデータを処理中...`;

    // Clear old markers
    markers.forEach(m => m.setMap(null));
    markers = [];
    document.getElementById('property-list').innerHTML = '';

    const knownIds = getKnownIds();
    let newCount = 0;
    const newKnownIds = []; // To update storage later
    const bounds = new google.maps.LatLngBounds();

    for (const prop of properties) {
        // Prepare display data
        const isNew = !knownIds.has(prop.id);
        if (isNew) {
            newCount++;
            newKnownIds.push(prop.id);
        }

        prop.isNew = isNew;

        // Try getting location
        if (prop.address) {
            const coords = await getLocation(prop.address);
            if (coords) {
                // Add marker
                const marker = new google.maps.Marker({
                    position: coords,
                    map: map,
                    title: prop.building_name || prop.address,
                    icon: isNew ? 'http://maps.google.com/mapfiles/ms/icons/red-dot.png' : 'http://maps.google.com/mapfiles/ms/icons/blue-dot.png',
                    animation: isNew ? google.maps.Animation.DROP : null
                });

                // Info Window
                const infoContent = `
                    <div class="map-info-window">
                        <h3>${prop.building_name || '名称不明'} ${isNew ? '<span style="color:red;font-size:0.8em">(NEW)</span>' : ''}</h3>
                        <p>価格: ${prop.price}<br>面積: ${prop.area}<br>築年: ${prop.built_year}</p>
                        <p style="font-size:0.8em;color:#666">${prop.address}</p>
                    </div>
                `;
                const infoWindow = new google.maps.InfoWindow({ content: infoContent });

                marker.addListener("click", () => {
                    infoWindow.open(map, marker);
                });

                markers.push(marker);
                bounds.extend(coords);
            }
        }

        // Add to Sidebar List
        addSidebarItem(prop);
    }

    // Update Storage with new IDs found in this session
    saveShowIds(newKnownIds);

    // Update Stats
    document.getElementById('count-total').innerText = properties.length;
    document.getElementById('count-new').innerText = newCount;
    statusMsg.innerText = '完了';

    // Fit map
    if (markers.length > 0) {
        map.fitBounds(bounds);
    }
}

function addSidebarItem(prop) {
    const div = document.createElement('div');
    div.className = `property-item ${prop.isNew ? 'new' : ''}`;
    div.innerHTML = `
        <div class="item-title">${prop.building_name || '名称なし'} ${prop.isNew ? '<span style="color:red;font-size:0.8em">NEW</span>' : ''}</div>
        <div class="item-details">
            ${prop.price} / ${prop.area}<br>
            ${prop.address}
        </div>
    `;
    div.addEventListener('click', () => {
        // Find marker and zoom
        // (Simplified matching by building name or logic needed if robust interaction desired)
    });
    document.getElementById('property-list').appendChild(div);
}

// Clear Storage
document.getElementById('clear-storage').addEventListener('click', () => {
    if (confirm('「過去に見た物件」の記録をすべて消去しますか？\n次回の読み込み時はすべて「NEW」扱いになります。')) {
        localStorage.removeItem(STORAGE_KEY_KNOWN_IDS);
        alert('消去しました。');
        location.reload();
    }
});
