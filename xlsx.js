(() => {
  const encoder = new TextEncoder();
  const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const spreadsheetNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const officeRelationships = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const packageRelationships = "http://schemas.openxmlformats.org/package/2006/relationships";
  const demoLink = /^https:\/\/vzorkin2010-tech\.github\.io\/srez-demo\/#lot-\d{3}$/;
  const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    let crc = byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return crc;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function block(size) {
    return new DataView(new ArrayBuffer(size));
  }

  function zip(entries) {
    const files = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;

    for (const [path, content] of entries) {
      const name = encoder.encode(path);
      const bytes = encoder.encode(content);
      const checksum = crc32(bytes);
      const local = block(30);
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 33, true);
      local.setUint32(14, checksum, true);
      local.setUint32(18, bytes.length, true);
      local.setUint32(22, bytes.length, true);
      local.setUint16(26, name.length, true);
      files.push(local.buffer, name, bytes);

      const central = block(46);
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(14, 33, true);
      central.setUint32(16, checksum, true);
      central.setUint32(20, bytes.length, true);
      central.setUint32(24, bytes.length, true);
      central.setUint16(28, name.length, true);
      central.setUint32(42, offset, true);
      directory.push(central.buffer, name);

      offset += local.byteLength + name.length + bytes.length;
      directorySize += central.byteLength + name.length;
    }

    const end = block(22);
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...files, ...directory, end.buffer], { type: mime });
  }

  function xmlText(value) {
    return String(value ?? "")
      .replace(/_x[0-9a-f]{4}_/gi, (literal) => `_x005F_${literal.slice(1)}`)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, (character) => {
        return `_x${character.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}_`;
      })
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\r/g, "&#13;");
  }

  function columnName(index) {
    let name = "";
    for (let column = index + 1; column > 0; column = Math.floor((column - 1) / 26)) {
      name = String.fromCharCode(65 + (column - 1) % 26) + name;
    }
    return name;
  }

  function worksheet(headers, rows) {
    const widths = headers.map((header) => String(header).length + 5);
    const hyperlinks = [];
    const grid = [headers, ...rows].map((row, rowIndex) => {
      const cells = headers.map((_, columnIndex) => {
        const value = row[columnIndex];
        const position = `${columnName(columnIndex)}${rowIndex + 3}`;
        const header = headers[columnIndex];
        const style = rowIndex === 0 ? ' s="1"' : "";
        if (rowIndex && header === "Ссылка" && typeof value === "string" && demoLink.test(value)) {
          hyperlinks.push({ position, value, id: `rId${hyperlinks.length + 1}` });
          widths[columnIndex] = Math.max(widths[columnIndex], 22);
          return `<c r="${position}" s="4" t="inlineStr"><is><t>Открыть карточку</t></is></c>`;
        }
        const cellLength = String(value ?? "").length + 3;
        widths[columnIndex] = Math.max(widths[columnIndex], cellLength);
        if (typeof value === "number" && Number.isFinite(value)) {
          return `<c r="${position}"${rowIndex && header === "Цена, ₽" ? ' s="2"' : style}><v>${value}</v></c>`;
        }
        if (rowIndex && header === "Дата" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
          const serial = Date.parse(`${value}T00:00:00Z`) / 86400000 + 25569;
          if (Number.isFinite(serial)) return `<c r="${position}" s="3"><v>${serial}</v></c>`;
        }
        return `<c r="${position}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlText(value)}</t></is></c>`;
      });
      return `<row r="${rowIndex + 3}" ht="${rowIndex ? 25 : 23}" customHeight="1">${cells.join("")}</row>`;
    });
    const columns = widths.map((width, index) => {
      const number = index + 1;
      return `<col min="${number}" max="${number}" width="${Math.min(Math.max(width, 12), 52)}" customWidth="1"/>`;
    });
    const linkRefs = hyperlinks.map(({ position, id }) => `<hyperlink ref="${position}" r:id="${id}"/>`).join("");
    const relationships = hyperlinks.map(({ value, id }) => `<Relationship Id="${id}" Type="${officeRelationships}/hyperlink" Target="${value}" TargetMode="External"/>`).join("");
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="${spreadsheetNamespace}" xmlns:r="${officeRelationships}">
  <sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  <cols>${columns.join("")}</cols>
  <sheetData><row r="1" ht="24" customHeight="1"><c r="A1" t="inlineStr"><is><t>Срез — вымышленные объявления</t></is></c></row>${grid.join("")}</sheetData>
  <autoFilter ref="A3:${columnName(headers.length - 1)}${rows.length + 3}"/>
  ${linkRefs ? `<hyperlinks>${linkRefs}</hyperlinks>` : ""}
</worksheet>`;
    return { xml, relationships: relationships && `<Relationships xmlns="${packageRelationships}">${relationships}</Relationships>` };
  }

  window.createSrezWorkbook = (headers, rows) => {
    const sheet = worksheet(headers, rows);
    const files = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${officeRelationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${spreadsheetNamespace}" xmlns:r="${officeRelationships}">
  <bookViews><workbookView activeTab="0"/></bookViews>
  <sheets><sheet name="Демообъявления" sheetId="1" r:id="rId1"/></sheets>
</workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${packageRelationships}">
  <Relationship Id="rId1" Type="${officeRelationships}/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="${officeRelationships}/styles" Target="styles.xml"/>
</Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${spreadsheetNamespace}">
  <numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="dd.mm.yyyy"/></numFmts>
  <fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><u/><sz val="11"/><color rgb="FF623990"/><name val="Arial"/></font></fonts>
  <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF322541"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf></cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`],
    ["xl/worksheets/sheet1.xml", sheet.xml]
    ];
    if (sheet.relationships) files.push(["xl/worksheets/_rels/sheet1.xml.rels", `<?xml version="1.0" encoding="UTF-8"?>\n${sheet.relationships}`]);
    return zip(files);
  };
})();
