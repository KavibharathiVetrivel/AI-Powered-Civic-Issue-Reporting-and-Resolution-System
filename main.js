// Auto-dismiss alerts
setTimeout(() => {
  document.querySelectorAll('.alert[data-auto]').forEach(el => {
    el.style.transition = 'opacity 0.4s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 400);
  });
}, 5000);

// Image preview
function initImagePreview(inputId, previewId) {
  const input = document.getElementById(inputId);
  const preview = document.getElementById(previewId);
  if (!input || !preview) return;
  input.addEventListener('change', function () {
    const file = this.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = e => {
        preview.src = e.target.result;
        preview.style.display = 'block';
      };
      reader.readAsDataURL(file);
    }
  });
}

// Copy to clipboard
function copyText(text, el) {
  navigator.clipboard.writeText(text).then(() => {
    const orig = el.textContent;
    el.textContent = 'Copied!';
    el.style.color = '#00c896';
    setTimeout(() => { el.textContent = orig; el.style.color = ''; }, 1500);
  });
}

// Filter table rows
function filterTable(tableId, inputVal, colIndex) {
  const rows = document.querySelectorAll(`#${tableId} tbody tr`);
  rows.forEach(row => {
    const cell = row.cells[colIndex];
    const match = cell && cell.textContent.toLowerCase().includes(inputVal.toLowerCase());
    row.style.display = match ? '' : 'none';
  });
}

// Load panchayats by district
function loadPanchayats(districtId, panSelectId) {
  const dist = document.getElementById(districtId)?.value;
  const sel = document.getElementById(panSelectId);
  if (!sel) return;
  if (!dist) { sel.innerHTML = '<option value="">-- Select Panchayat --</option>'; return; }
  sel.innerHTML = '<option value="">Loading...</option>';
  fetch('/api/panchayats_by_district?district=' + encodeURIComponent(dist))
    .then(r => r.json())
    .then(pans => {
      sel.innerHTML = '<option value="">-- Select Panchayat --</option>';
      if (pans.length === 0) {
        sel.innerHTML = '<option value="">No panchayats in this district</option>';
      } else {
        pans.forEach(p => {
          sel.innerHTML += `<option value="${p.name}">${p.name}</option>`;
        });
      }
    });
}

// Modal
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
  }
});

// GPS location
function getLocation(latId, lngId, statusId) {
  const statusEl = document.getElementById(statusId);
  if (statusEl) statusEl.textContent = 'Getting location...';
  if (!navigator.geolocation) {
    if (statusEl) statusEl.textContent = 'Geolocation not supported';
    return;
  }
  navigator.geolocation.getCurrentPosition(pos => {
    const lat = pos.coords.latitude.toFixed(6);
    const lng = pos.coords.longitude.toFixed(6);
    if (document.getElementById(latId)) document.getElementById(latId).value = lat;
    if (document.getElementById(lngId)) document.getElementById(lngId).value = lng;
    if (statusEl) {
      statusEl.textContent = `📍 ${lat}, ${lng}`;
      statusEl.style.color = '#00c896';
    }
    // Update map if present
    if (window._map) {
      const latlng = [parseFloat(lat), parseFloat(lng)];
      window._map.setView(latlng, 16);
      if (window._marker) window._marker.setLatLng(latlng);
      else window._marker = L.marker(latlng).addTo(window._map);
    }
  }, err => {
    if (statusEl) statusEl.textContent = 'Location access denied. Please enable GPS.';
    statusEl.style.color = '#ff5252';
  }, { enableHighAccuracy: true });
}

document.addEventListener('DOMContentLoaded', () => {
  initImagePreview('imgInput', 'imgPreview');
  initImagePreview('proofInput', 'proofPreview');
});
