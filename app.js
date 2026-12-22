(function () {
  'use strict';
  var D = window.CN;
  var $ = function (id) { return document.getElementById(id); };
  var n0 = function (v) { return Math.round(v).toLocaleString('en-US'); };
  var mb = function (b) { return b >= 1e5 ? (b / 1e6).toFixed(2) + ' MB' : (b / 1e3).toFixed(0) + ' KB'; };
  var queries = Object.keys(D.queries);
  var state = { q: queries[0], o: 'GeoParquet, Hilbert sorted' };

  var map = L.map('map', { zoomSnap: 0.25, scrollWheelZoom: false });
  L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryTopo/MapServer/tile/{z}/{y}/{x}', { maxZoom: 18, attribution: 'USGS The National Map' }).addTo(map);
  var layer = L.layerGroup().addTo(map);
  var rect = function (b) { return [[b[1], b[0]], [b[3], b[2]]]; };
  var hits = function (r, b) { return r[0] <= b[2] && r[2] >= b[0] && r[1] <= b[3] && r[3] >= b[1]; };

  function drawMap(fit) {
    layer.clearLayers();
    var b = D.queries[state.q], n = 0;
    D.rowgroups[state.o].forEach(function (r, i) {
      var h = hits(r, b); if (h) n++;
      L.rectangle(rect(r), { color: h ? '#257de0' : '#6a4ce2', weight: h ? 2 : 1, opacity: h ? 0.95 : 0.6, fill: h, fillOpacity: 0.06 })
        .bindTooltip('Row group ' + (i + 1) + (h ? ': overlaps the query, downloaded' : ': skipped')).addTo(layer);
    });
    var q = L.rectangle(rect(b), { color: '#f47230', weight: 3, fillColor: '#f47230', fillOpacity: 0.25 }).addTo(layer);
    $('rg-count').textContent = n + ' of ' + D.rowgroups[state.o].length + ' row groups must be read';
    if (fit) map.fitBounds(q.getBounds().pad(12));
  }

  function seg(id, onPick) {
    Array.prototype.forEach.call(document.querySelectorAll('#' + id + ' button'), function (btn) {
      btn.onclick = function () {
        Array.prototype.forEach.call(document.querySelectorAll('#' + id + ' button'), function (x) { x.classList.remove('on'); });
        btn.classList.add('on'); onPick(btn.getAttribute('data-k'));
      };
    });
  }
  $('qsel').innerHTML = queries.map(function (q, i) { return '<button data-k="' + q + '"' + (i === 0 ? ' class="on"' : '') + '>' + q.replace(/, \d km$/, '') + '</button>'; }).join('');
  seg('qsel', function (k) { state.q = k; drawMap(true); drawVec(); });
  seg('osel', function (k) { state.o = k; drawMap(false); });

  function table(id, cols, rows) {
    var el = $(id), key = null, asc = true;
    function draw() {
      var r = rows.slice();
      if (key !== null) r.sort(function (a, b) { var x = a[key], y = b[key]; return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1); });
      el.innerHTML = '<thead><tr>' + cols.map(function (c, i) { return '<th data-i="' + i + '" style="cursor:pointer;' + (c.num ? 'text-align:right' : '') + '">' + c.t + '</th>'; }).join('') + '</tr></thead><tbody>' +
        r.map(function (row) { return '<tr>' + cols.map(function (c) { return '<td' + (c.num ? ' style="text-align:right"' : '') + '>' + c.f(row) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody>';
      Array.prototype.forEach.call(el.querySelectorAll('th'), function (th) {
        th.onclick = function () { var k = cols[+th.getAttribute('data-i')].k; if (key === k) asc = !asc; else { key = k; asc = false; } draw(); };
      });
    }
    draw();
  }

  function drawVec() {
    var full = {};
    D.vector.filter(function (r) { return r.query === 'Whole file'; }).forEach(function (r) { full[r.format] = r.bytes; });
    table('vec-tbl', [
      { t: 'Format', k: 'format', f: function (r) { return r.format; } },
      { t: 'Parcels found', k: 'parcels', num: 1, f: function (r) { return n0(r.parcels); } },
      { t: 'Requests', k: 'requests', num: 1, f: function (r) { return n0(r.requests); } },
      { t: 'Downloaded', k: 'bytes', num: 1, f: function (r) { return mb(r.bytes); } },
      { t: 'Share of a full read', k: 'share', num: 1, f: function (r) { return (100 * r.share).toFixed(1) + '%'; } },
      { t: 'Row groups read', k: 'row_groups_read', num: 1, f: function (r) { return r.row_groups_read == null ? '' : r.row_groups_read + ' of 36'; } },
      { t: 'Seconds (local)', k: 'seconds', num: 1, f: function (r) { return r.seconds.toFixed(2); } }
    ], D.vector.filter(function (r) { return r.query === state.q; }).map(function (r) { var o = Object.assign({}, r); o.share = r.bytes / full[r.format]; return o; }));
  }

  table('ras-tbl', [
    { t: 'Question', k: 'task', f: function (r) { return r.task; } },
    { t: 'Layout', k: 'layout', f: function (r) { return r.layout; } },
    { t: 'Requests', k: 'requests', num: 1, f: function (r) { return n0(r.requests); } },
    { t: 'Downloaded', k: 'bytes', num: 1, f: function (r) { return mb(r.bytes); } }
  ], D.raster);
  table('real-tbl', [
    { t: 'Question', k: 'task', f: function (r) { return r.task; } },
    { t: 'Seconds over the internet', k: 'seconds_over_internet', num: 1, f: function (r) { return r.seconds_over_internet.toFixed(2); } },
    { t: 'Same answer', k: 'same_answer_as_local', f: function (r) { return r.same_answer_as_local ? 'Yes' : 'No'; } }
  ], D.real);
  table('stac-tbl', [
    { t: 'Place', k: 'place', f: function (r) { return r.place; } },
    { t: 'Catalog items that cover it', k: 'items', f: function (r) { return r.items; } }
  ], D.search);

  drawMap(true); drawVec();
})();
