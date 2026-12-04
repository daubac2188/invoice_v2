/* AU Invoice Editor — plain static app, no backend.
 * Totals: Subtotal = sum(line totals)
 *          GST      = Subtotal x GST%
 *          Total    = Subtotal + GST
 * Layout: logo + company name on top, INVOICE, client/meta blocks,
 * 6 item rows (first row only has placeholders), Subtotal/GST/Total,
 * Due Date, notes, Bank Details, footer address on one line.
 */
(function () {
  'use strict';

  var START_ROWS = 6;
  var DEFAULT_GST = 10;
  var itemsBody = document.getElementById('itemsBody');
  var subtotalEl = document.getElementById('subtotalValue');
  var gstEl = document.getElementById('gstValue');
  var totalEl = document.getElementById('totalValue');
  var gstRateEl = document.getElementById('gstRate');
  var toastEl = document.getElementById('toast');
  var logoBox = document.getElementById('logoBox');
  var logoImg = null; // Created only after a logo loads successfully; no <img> in the markup before upload.
  var logoPlaceholder = document.getElementById('logoPlaceholder');
  var logoInput = document.getElementById('logoInput');
  var footerAddressEl = document.getElementById('footerAddress');
  var invoiceDateEl = document.getElementById('invoiceDate');

  /* Invoice Date: today's date in Australian DD/MM/YYYY format,
   * from the user's local timezone. The field stays click-to-edit,
   * so the user can change it manually afterwards. */
  function todayDateString() {
    var now = new Date(); // local timezone
    var dd = String(now.getDate()).padStart(2, '0');
    var mm = String(now.getMonth() + 1).padStart(2, '0');
    var yyyy = String(now.getFullYear());
    return dd + '/' + mm + '/' + yyyy;
  }

  function setInvoiceDateToToday() {
    if (invoiceDateEl) invoiceDateEl.textContent = todayDateString();
  }

  /* Client fields start empty (placeholders show) — per the user's
   * GitHub web edit "Refactor client information fields to be empty".
   * resetInvoice() therefore clears them instead of restoring label text. */
  var CLIENT_DEFAULTS = [
    '',
    '',
    '',
    '',
  ];

  var logoDataUrl = null;

  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3000);
  }

  function money(n) {
    return '$ ' + Number(n || 0).toLocaleString('en-AU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function num(value, fallback) {
    var n = parseFloat(value);
    return isFinite(n) ? n : (fallback || 0);
  }

  function textOf(el) {
    return (el ? el.textContent : '').trim();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ---------- Logo ---------- */

  function setLogo(dataUrl) {
    // Remove any previous logo image first (also the Clear path).
    if (logoImg) { logoImg.remove(); logoImg = null; }
    logoDataUrl = dataUrl || null;
    if (!logoDataUrl) {
      logoPlaceholder.style.display = '';
      return;
    }
    // Create the <img> only now, and only show it once it loads
    // successfully — before upload there is no <img> at all, so no
    // broken-image icon can appear.
    var img = document.createElement('img');
    img.className = 'logo-img';
    img.alt = 'Company logo';
    img.onload = function () {
      logoImg = img;
      logoPlaceholder.style.display = 'none';
    };
    img.onerror = function () {
      img.remove();
      logoImg = null;
      logoDataUrl = null;
      logoPlaceholder.style.display = '';
      toast('Could not load that logo image.');
    };
    logoBox.insertBefore(img, logoInput);
    img.src = logoDataUrl;
  }

  logoBox.addEventListener('click', function () { logoInput.click(); });
  logoBox.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); logoInput.click(); }
  });
  logoInput.addEventListener('change', function () {
    var file = logoInput.files && logoInput.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast('Please choose an image file for the logo.'); return; }
    var reader = new FileReader();
    reader.onload = function () { setLogo(reader.result); toast('Logo added'); };
    reader.onerror = function () { toast('Could not read that logo file.'); };
    reader.readAsDataURL(file);
    logoInput.value = '';
  });

  /* ---------- Line items ---------- */

  function addRow(desc, qty, price, isFirst) {
    var tr = document.createElement('tr');

    var descTd = document.createElement('td');
    var descSpan = document.createElement('span');
    descSpan.className = 'editable';
    descSpan.contentEditable = 'true';
    descSpan.spellcheck = false;
    // Placeholder text on the first row only.
    descSpan.setAttribute('data-placeholder', isFirst ? 'Description' : '');
    descSpan.textContent = desc || '';
    descTd.appendChild(descSpan);
    tr.appendChild(descTd);

    var qtyTd = document.createElement('td');
    qtyTd.className = 'col-qty';
    var qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '0';
    qtyInput.step = '1';
    qtyInput.className = 'qty-input';
    if (isFirst) qtyInput.placeholder = 'Quantity';
    qtyInput.value = qty == null ? '' : String(qty);
    qtyInput.setAttribute('aria-label', 'Quantity');
    qtyTd.appendChild(qtyInput);
    tr.appendChild(qtyTd);

    var priceTd = document.createElement('td');
    priceTd.className = 'col-price';
    var priceInput = document.createElement('input');
    priceInput.type = 'number';
    priceInput.min = '0';
    priceInput.step = '0.01';
    priceInput.className = 'price-input';
    if (isFirst) priceInput.placeholder = 'Unit Price';
    priceInput.value = price == null ? '' : String(price);
    priceInput.setAttribute('aria-label', 'Unit Price');
    priceTd.appendChild(priceInput);
    tr.appendChild(priceTd);

    var totalTd = document.createElement('td');
    totalTd.className = 'col-total row-total';
    totalTd.textContent = '$ 0.00';
    tr.appendChild(totalTd);

    var removeTd = document.createElement('td');
    removeTd.className = 'col-remove';
    var removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'remove-row';
    removeBtn.textContent = '×';
    removeBtn.title = 'Remove row';
    removeBtn.setAttribute('aria-label', 'Remove row');
    removeBtn.addEventListener('click', function () {
      tr.remove();
      recalc();
    });
    removeTd.appendChild(removeBtn);
    tr.appendChild(removeTd);

    qtyInput.addEventListener('input', recalc);
    priceInput.addEventListener('input', recalc);
    priceInput.addEventListener('blur', function () {
      if (priceInput.value !== '') priceInput.value = num(priceInput.value).toFixed(2);
    });

    itemsBody.appendChild(tr);
    return tr;
  }

  function getRows() {
    var rows = [];
    var trs = itemsBody.querySelectorAll('tr');
    trs.forEach(function (tr) {
      var desc = tr.querySelector('td .editable');
      var qtyInput = tr.querySelector('.qty-input');
      var priceInput = tr.querySelector('.price-input');
      var totalElRow = tr.querySelector('.row-total');
      rows.push({
        el: tr,
        description: desc ? textOf(desc) : '',
        qty: qtyInput ? num(qtyInput.value) : 0,
        price: priceInput ? num(priceInput.value) : 0,
        totalEl: totalElRow,
      });
    });
    return rows;
  }

  function recalc() {
    var subtotal = 0;
    getRows().forEach(function (r) {
      var lineTotal = r.qty * r.price;
      subtotal += lineTotal;
      if (r.totalEl) r.totalEl.textContent = money(lineTotal);
    });
    var gstRate = num(gstRateEl.value, DEFAULT_GST);
    var gst = subtotal * (gstRate / 100);
    var total = subtotal + gst;
    subtotalEl.textContent = money(subtotal);
    gstEl.textContent = money(gst);
    totalEl.textContent = money(total);
    return { subtotal: subtotal, gst: gst, total: total, gstRate: gstRate };
  }

  /* ---------- Reset ---------- */

  function resetInvoice() {
    document.querySelector('.company-name').textContent = 'Your Company Name';
    setLogo(null);
    document.querySelectorAll('.client-block .editable').forEach(function (el, i) {
      el.textContent = CLIENT_DEFAULTS[i] || '';
    });
    document.querySelectorAll('.meta-value').forEach(function (el) { el.textContent = ''; });
    setInvoiceDateToToday();
    itemsBody.innerHTML = '';
    for (var i = 0; i < START_ROWS; i++) addRow('', '', '', i === 0);
    gstRateEl.value = String(DEFAULT_GST);
    var due = document.querySelector('.due-date .editable');
    if (due) due.textContent = '';
    var notes = document.querySelector('.notes');
    if (notes) notes.textContent = '';
    document.querySelectorAll('.bank-value').forEach(function (el) { el.textContent = ''; });
    if (footerAddressEl) footerAddressEl.textContent = '';
    recalc();
    toast('New invoice started');
  }

  /* ---------- Shared invoice data ---------- */

  function getMetaValues() {
    var vals = document.querySelectorAll('.meta-value');
    return {
      date: vals[0] ? textOf(vals[0]) : '',
      number: vals[1] ? textOf(vals[1]) : '',
      reference: vals[2] ? textOf(vals[2]) : '',
    };
  }

  function collectInvoice() {
    // Client fields in order: company, attention name, street, state.
    // "Attention:" is a fixed static label, not an editable field, so it is
    // prepended here (and in print/PDF) rather than stored in the field.
    var clientFields = [];
    document.querySelectorAll('.client-block .editable').forEach(function (el) { clientFields.push(textOf(el)); });
    var clientLines = [
      clientFields[0] || '',
      clientFields[1] ? 'Attention: ' + clientFields[1] : 'Attention:',
      clientFields[2] || '',
      clientFields[3] || '',
    ];
    var bankLabels = ['Bank Name', 'Account Name', 'BSB', 'Account No.'];
    var bankValues = [];
    document.querySelectorAll('.bank-value').forEach(function (el) { bankValues.push(textOf(el)); });
    var due = document.querySelector('.due-date .editable');
    var notesEl = document.querySelector('.notes');
    return {
      company: textOf(document.querySelector('.company-name')) || 'Your Company Name',
      logo: logoDataUrl,
      clientLines: clientLines,
      meta: getMetaValues(),
      rows: getRows(),
      totals: recalc(),
      due: due ? textOf(due) : '',
      notes: notesEl ? textOf(notesEl) : '',
      bankLabels: bankLabels,
      bankValues: bankValues,
      footerAddress: footerAddressEl ? textOf(footerAddressEl) : '',
    };
  }

  /* ---------- PDF ---------- */

  function savePdf() {
    var jspdf = window.jspdf;
    if (!jspdf || !jspdf.jsPDF) {
      toast('PDF library failed to load — check your internet connection and try again.');
      return;
    }
    try {
      var doc = new jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
      var pageW = 210, pageH = 297, margin = 15, right = pageW - margin;
      var y = 18;

      function ensureSpace(needed) {
        if (y + needed > pageH - 15) { doc.addPage(); y = 18; }
      }

      var inv = collectInvoice();
      var totals = inv.totals;

      doc.setFont('helvetica', 'normal');
      // Logo + company name at the top.
      var nameX = margin;
      if (inv.logo) {
        try {
          var fmt = inv.logo.indexOf('image/png') === 5 ? 'PNG' : 'JPEG';
          doc.addImage(inv.logo, fmt, margin, y - 6, 28, 18);
          nameX = margin + 33;
        } catch (e) { /* logo that jsPDF cannot decode: keep the name only */ }
      }
      doc.setFontSize(22);
      doc.text(inv.company, nameX, y + 4);
      y += 14;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('INVOICE', margin, y); y += 12;

      // Header blocks: client | meta
      var startY = y;
      doc.setFontSize(10);
      // Client's Company Name bold; the client's name after "Attention:"
      // bold with a regular-weight "Attention:" label; other lines normal.
      inv.clientLines.forEach(function (line, i) {
        if (i === 0) {
          doc.setFont('helvetica', 'bold');
          doc.text(line, margin, y);
        } else if (i === 1 && line.indexOf('Attention: ') === 0) {
          doc.setFont('helvetica', 'normal');
          doc.text('Attention: ', margin, y);
          doc.setFont('helvetica', 'bold');
          doc.text(line.slice('Attention: '.length), margin + doc.getTextWidth('Attention: '), y);
        } else {
          doc.setFont('helvetica', 'normal');
          doc.text(line, margin, y);
        }
        y += 5;
      });
      var metaY = startY;
      doc.setFont('helvetica', 'bold');
      var metaRows = [
        ['Invoice Date', inv.meta.date],
        ['Invoice Number', inv.meta.number],
        ['Reference/PO #', inv.meta.reference],
      ];
      metaRows.forEach(function (row) {
        doc.text(row[0], 110, metaY);
        doc.setFont('helvetica', 'normal');
        doc.text(row[1], 150, metaY);
        doc.setFont('helvetica', 'bold');
        metaY += 5;
      });
      y = Math.max(y, metaY) + 10;

      // Table header
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Description', margin, y);
      doc.text('Quantity', 115, y, { align: 'right' });
      doc.text('Unit Price', 150, y, { align: 'right' });
      doc.text('Total price AUD', right, y, { align: 'right' });
      y += 3;
      doc.setDrawColor(0); doc.setLineWidth(0.5); doc.line(margin, y, right, y); y += 6;

      // Table rows
      doc.setFont('helvetica', 'normal');
      inv.rows.forEach(function (r, i) {
        ensureSpace(10);
        if (i % 2 === 1) {
          doc.setFillColor(239, 239, 239);
          doc.rect(margin, y - 4, right - margin, 8, 'F');
        }
        var desc = r.description || '';
        if (desc.length > 70) desc = desc.slice(0, 67) + '...';
        doc.text(desc, margin, y);
        if (r.qty) doc.text(String(r.qty), 115, y, { align: 'right' });
        if (r.price) doc.text(money(r.price), 150, y, { align: 'right' });
        doc.text(money(r.qty * r.price), right, y, { align: 'right' });
        y += 8;
      });
      y += 4;

      // Totals
      var totalsX = 120;
      doc.text('Subtotal AUD', totalsX, y);
      doc.text(money(totals.subtotal), right, y, { align: 'right' }); y += 6;
      doc.text('GST (' + totals.gstRate + '%) AUD', totalsX, y);
      doc.text(money(totals.gst), right, y, { align: 'right' }); y += 4;
      doc.setLineWidth(0.8); doc.line(totalsX, y, right, y); y += 7;
      doc.setFont('helvetica', 'bold');
      doc.text('TOTAL AUD', totalsX, y);
      doc.text(money(totals.total), right, y, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      y += 14;

      // Due date / notes
      ensureSpace(20);
      doc.setFont('helvetica', 'bold');
      doc.text('Due Date:', margin, y);
      doc.setFont('helvetica', 'normal');
      doc.text(inv.due, margin + 25, y);
      y += 10;
      doc.text('Additional notes', margin, y); y += 6;
      if (inv.notes) {
        var wrapped = doc.splitTextToSize(inv.notes, right - margin);
        wrapped.forEach(function (line) { ensureSpace(6); doc.text(line, margin, y); y += 5; });
      }
      y += 8;

      // Bank details
      ensureSpace(30);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text('Bank Details', margin, y); y += 8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      inv.bankValues.forEach(function (val, i) {
        ensureSpace(6);
        doc.setFont('helvetica', 'bold');
        doc.text(inv.bankLabels[i], margin, y);
        doc.setFont('helvetica', 'normal');
        doc.text(val, margin + 35, y);
        y += 6;
      });
      y += 6;

      // Footer: company address on one line
      if (inv.footerAddress) {
        ensureSpace(10);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(inv.footerAddress, margin, y);
      }

      var filename = (inv.meta.number ? inv.meta.number.replace(/[^A-Za-z0-9-_]+/g, '-') : 'invoice') + '.pdf';
      doc.save(filename);
      toast('PDF downloaded: ' + filename);
    } catch (err) {
      toast('Could not create the PDF: ' + (err && err.message ? err.message : 'unknown error'));
    }
  }

  /* ---------- Print (new tab, auto print dialog) ---------- */

  function buildPrintHTML(inv) {
    var totals = inv.totals;
    var rowsHtml = inv.rows.map(function (r, i) {
      return '<tr class="' + (i % 2 === 1 ? 'alt' : '') + '"><td>' + escapeHtml(r.description) +
        '</td><td class="num">' + (r.qty ? escapeHtml(String(r.qty)) : '') +
        '</td><td class="num">' + (r.price ? escapeHtml(money(r.price)) : '') +
        '</td><td class="num">' + escapeHtml(money(r.qty * r.price)) + '</td></tr>';
    }).join('');
    // Client's Company Name bold; the client's name after "Attention:"
    // bold with a regular-weight "Attention:" label; other lines normal.
    var clientHtml = inv.clientLines.map(function (line, i) {
      if (i === 0) return '<p><strong>' + escapeHtml(line) + '</strong></p>';
      if (i === 1 && line.indexOf('Attention: ') === 0) {
        return '<p>Attention: <strong>' + escapeHtml(line.slice('Attention: '.length)) + '</strong></p>';
      }
      return '<p>' + escapeHtml(line) + '</p>';
    }).join('');
    var bankHtml = inv.bankValues.map(function (val, i) {
      return '<p><strong>' + escapeHtml(inv.bankLabels[i]) + '</strong> ' + escapeHtml(val) + '</p>';
    }).join('');
    var logoHtml = inv.logo
      ? '<img src="' + inv.logo + '" alt="Company logo" style="max-width:120px;max-height:70px;object-fit:contain;">'
      : '';
    return '<!DOCTYPE html><html lang="en-AU"><head><meta charset="UTF-8">' +
      '<title>Invoice ' + escapeHtml(inv.meta.number) + '</title>' +
      '<style>body{font-family:Arial,Helvetica,sans-serif;color:#222;margin:0}' +
      '.paper{padding:15mm}.brand{display:flex;align-items:center;gap:16px;margin-bottom:28px}' +
      '.company{font-size:38px;margin:0;line-height:1.15}' +
      'h1{font-size:26px;margin:0 0 18px;color:#333}' +
      '.head{display:flex;justify-content:space-between;gap:24px;margin-bottom:40px}' +
      '.head p{margin:0 0 4px}.meta-row{margin-bottom:10px}.meta-row b{display:inline-block;width:118px}' +
      'table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:8px 6px;vertical-align:top}' +
      'th{border-bottom:2px solid #222}.num{text-align:right;white-space:nowrap}' +
      'tbody td{border-bottom:1px solid #ddd}tr.alt{background:#efefef}' +
      '.totals{margin-left:auto;width:340px}.total-row{display:flex;justify-content:space-between;padding:6px 0}' +
      '.grand{border-top:2px solid #222;margin-top:6px;padding-top:10px;font-weight:700}' +
      '.fields{margin-top:36px}.notes{min-height:48px}' +
      '.bank{margin-top:36px}.bank p{margin:0 0 4px}' +
      '.footer{margin-top:36px;color:#444}' +
      '@page{size:A4;margin:15mm}</style></head><body><div class="paper">' +
      '<div class="brand">' + logoHtml + '<p class="company">' + escapeHtml(inv.company) + '</p></div>' +
      '<h1>INVOICE</h1>' +
      '<div class="head"><div>' + clientHtml + '</div><div>' +
      '<p class="meta-row"><b>Invoice Date</b> ' + escapeHtml(inv.meta.date) + '</p>' +
      '<p class="meta-row"><b>Invoice Number</b> ' + escapeHtml(inv.meta.number) + '</p>' +
      '<p class="meta-row"><b>Reference/PO #</b> ' + escapeHtml(inv.meta.reference) + '</p>' +
      '</div></div>' +
      '<table><thead><tr><th>Description</th><th class="num">Quantity</th><th class="num">Unit Price</th><th class="num">Total price AUD</th></tr></thead>' +
      '<tbody>' + rowsHtml + '</tbody></table>' +
      '<div class="totals">' +
      '<div class="total-row"><span>Subtotal AUD</span><span>' + escapeHtml(money(totals.subtotal)) + '</span></div>' +
      '<div class="total-row"><span>GST (' + escapeHtml(String(totals.gstRate)) + '%) AUD</span><span>' + escapeHtml(money(totals.gst)) + '</span></div>' +
      '<div class="total-row grand"><span>TOTAL AUD</span><span>' + escapeHtml(money(totals.total)) + '</span></div>' +
      '</div>' +
      '<div class="fields"><p><strong>Due Date:</strong> ' + escapeHtml(inv.due) + '</p>' +
      '<p>Additional notes</p><p class="notes">' + escapeHtml(inv.notes) + '</p></div>' +
      '<div class="bank"><h4>Bank Details</h4>' + bankHtml + '</div>' +
      (inv.footerAddress ? '<div class="footer"><p>' + escapeHtml(inv.footerAddress) + '</p></div>' : '') +
      '</div></body></html>';
  }

  function printInvoice() {
    try {
      var html = buildPrintHTML(collectInvoice());
      var win = window.open('', '_blank');
      if (!win) { window.print(); return; }
      win.document.write(html);
      win.document.close();
      win.focus();
      setTimeout(function () {
        try { win.print(); } catch (e) { window.print(); }
      }, 250);
    } catch (err) {
      window.print();
    }
  }

  /* ---------- Wire up ---------- */

  for (var i = 0; i < START_ROWS; i++) addRow('', '', '', i === 0);

  setInvoiceDateToToday();
  gstRateEl.addEventListener('input', recalc);

  document.getElementById('addRowBtn').addEventListener('click', function () {
    addRow('', '', '', itemsBody.querySelectorAll('tr').length === 0);
    recalc();
  });
  document.getElementById('savePdfBtn').addEventListener('click', savePdf);
  document.getElementById('printBtn').addEventListener('click', printInvoice);
  document.getElementById('clearBtn').addEventListener('click', function () {
    if (window.confirm('Start a new invoice? This clears all fields on this invoice.')) {
      resetInvoice();
    }
  });

  recalc();
})();
