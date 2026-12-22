// Generador OOXML (.xlsx) puro en TypeScript, sin dependencias externas.
import { hoy, nombreMes } from './format';
import type { Categoria, Movimiento, Tipo } from './types';

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MS_POR_DIA = 86_400_000;
const EPOCA_EXCEL_UTC = Date.UTC(1899, 11, 30);

const ESTILO = {
  DEFECTO: 0,
  CAB_IZQ: 1,
  CAB_DER: 2,
  FECHA: 3,
  TEXTO: 4,
  MONEDA: 5,
  MONEDA_INGRESO: 6,
  MONEDA_EGRESO: 7,
  ENTERO: 8,
  PORCENTAJE: 9,
  TOTAL_TEXTO: 10,
  TOTAL_MONEDA: 11,
  TOTAL_INGRESO: 12,
  TOTAL_EGRESO: 13,
  TOTAL_ENTERO: 14,
  TOTAL_PORCENTAJE: 15,
} as const;

const encoder = new TextEncoder();

// ---------- CRC-32 IEEE 802.3 y empaquetador ZIP STORE ----------

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tabla[i] = c >>> 0;
  }
  return tabla;
})();

function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) {
    c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(fecha: Date): { dosTime: number; dosDate: number } {
  const y = Math.max(1980, fecha.getFullYear()) - 1980;
  const dosTime = (fecha.getHours() << 11) | (fecha.getMinutes() << 5) | Math.floor(fecha.getSeconds() / 2);
  const dosDate = (y << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate();
  return { dosTime, dosDate };
}

interface EntradaZip {
  nombre: string;
  datos: Uint8Array;
}

function crearZip(entradas: EntradaZip[], fecha = new Date()): Uint8Array<ArrayBuffer> {
  const { dosTime, dosDate } = dosDateTime(fecha);
  const partes: Uint8Array[] = [];
  const directorio: Uint8Array[] = [];
  let offset = 0;

  for (const entrada of entradas) {
    const nombreBytes = encoder.encode(entrada.nombre);
    const datos = entrada.datos;
    const crc = crc32(datos);

    const local = new Uint8Array(30 + nombreBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, datos.length, true);
    lv.setUint32(22, datos.length, true);
    lv.setUint16(26, nombreBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nombreBytes, 30);

    partes.push(local, datos);

    const central = new Uint8Array(46 + nombreBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); // UTF-8
    cv.setUint16(10, 0, true); // STORE
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, datos.length, true);
    cv.setUint32(24, datos.length, true);
    cv.setUint16(28, nombreBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nombreBytes, 46);

    directorio.push(central);
    offset += local.length + datos.length;
  }

  let cdSize = 0;
  for (const d of directorio) cdSize += d.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entradas.length, true);
  ev.setUint16(10, entradas.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + cdSize + eocd.length;
  const salida = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const p of partes) {
    salida.set(p, pos);
    pos += p.length;
  }
  for (const d of directorio) {
    salida.set(d, pos);
    pos += d.length;
  }
  salida.set(eocd, pos);
  return salida;
}

// ---------- Helpers OOXML ----------

export function fechaASerialExcel(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - EPOCA_EXCEL_UTC) / MS_POR_DIA;
}

function escaparXml(s: string): string {
  return s
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetra(indice0: number): string {
  let n = indice0 + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function refCelda(fila: number, col0: number): string {
  return `${colLetra(col0)}${fila}`;
}

function celdaTexto(fila: number, col0: number, valor: string, estilo: number): string {
  return `<c r="${refCelda(fila, col0)}" t="inlineStr" s="${estilo}"><is><t xml:space="preserve">${escaparXml(valor)}</t></is></c>`;
}

function celdaNumero(fila: number, col0: number, valor: number, estilo: number): string {
  return `<c r="${refCelda(fila, col0)}" s="${estilo}"><v>${valor}</v></c>`;
}

function celdaFormula(fila: number, col0: number, formula: string, valorCacheado: number, estilo: number): string {
  return `<c r="${refCelda(fila, col0)}" s="${estilo}"><f>${escaparXml(formula)}</f><v>${valorCacheado}</v></c>`;
}

function filaXml(num: number, celdas: string[], altura?: number): string {
  const ht = altura ? ` ht="${altura}" customHeight="1"` : '';
  return `<row r="${num}"${ht}>${celdas.join('')}</row>`;
}

function construirHoja(opts: {
  anchos: number[];
  filas: string[];
  ultimaCol0: number;
  ultimaFila: number;
  activa?: boolean;
  autoFilterRef?: string;
}): string {
  const cols = opts.anchos
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');
  const dim = `A1:${refCelda(Math.max(1, opts.ultimaFila), opts.ultimaCol0)}`;
  const tab = opts.activa ? ' tabSelected="1"' : '';
  const filtro = opts.autoFilterRef ? `<autoFilter ref="${opts.autoFilterRef}"/>` : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<dimension ref="${dim}"/>` +
    `<sheetViews><sheetView workbookViewId="0"${tab}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    '<sheetFormatPr defaultRowHeight="20"/>' +
    `<cols>${cols}</cols>` +
    `<sheetData>${opts.filas.join('')}</sheetData>` +
    filtro +
    '</worksheet>'
  );
}

// ---------- Estilos y metadatos OOXML ----------

const CONTENT_TYPES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
  '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
  '</Types>';

const ROOT_RELS_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
  '</Relationships>';

const WORKBOOK_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
  '<sheets>' +
  '<sheet name="Movimientos" sheetId="1" r:id="rId1"/>' +
  '<sheet name="Resumen mensual" sheetId="2" r:id="rId2"/>' +
  '<sheet name="Por categoría" sheetId="3" r:id="rId3"/>' +
  '</sheets>' +
  '</workbook>';

const WORKBOOK_RELS_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>' +
  '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
  '</Relationships>';

const STYLES_XML =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="4">' +
  '<numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00;&quot;$&quot;0.00"/>' +
  '<numFmt numFmtId="165" formatCode="dd/mm/yyyy"/>' +
  '<numFmt numFmtId="166" formatCode="0.0%"/>' +
  '<numFmt numFmtId="167" formatCode="#,##0"/>' +
  '</numFmts>' +
  '<fonts count="7">' +
  '<font><sz val="11"/><color rgb="FF121212"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FF121212"/><name val="Calibri"/></font>' +
  '<font><sz val="11"/><color rgb="FF15803D"/><name val="Calibri"/></font>' +
  '<font><sz val="11"/><color rgb="FFB91C1C"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FF15803D"/><name val="Calibri"/></font>' +
  '<font><b/><sz val="11"/><color rgb="FFB91C1C"/><name val="Calibri"/></font>' +
  '</fonts>' +
  '<fills count="4">' +
  '<fill><patternFill patternType="none"/></fill>' +
  '<fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF18181B"/><bgColor indexed="64"/></patternFill></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFF4F4F5"/><bgColor indexed="64"/></patternFill></fill>' +
  '</fills>' +
  '<borders count="3">' +
  '<border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE4E4E7"/></bottom><diagonal/></border>' +
  '<border><left/><right/><top style="thin"><color rgb="FF18181B"/></top><bottom style="double"><color rgb="FF18181B"/></bottom><diagonal/></border>' +
  '</borders>' +
  '<cellStyleXfs count="1">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>' +
  '</cellStyleXfs>' +
  '<cellXfs count="16">' +
  // 0: default
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  // 1: cabecera izq
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
  // 2: cabecera der
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 3: fecha centrada
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
  // 4: texto fila
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
  // 5: moneda neutra
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 6: moneda ingreso (verde)
  '<xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 7: moneda egreso (rojo)
  '<xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 8: entero
  '<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 9: porcentaje
  '<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 10: total texto
  '<xf numFmtId="0" fontId="2" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
  // 11: total moneda neutra
  '<xf numFmtId="164" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 12: total moneda verde
  '<xf numFmtId="164" fontId="5" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 13: total moneda rojo
  '<xf numFmtId="164" fontId="6" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 14: total entero
  '<xf numFmtId="167" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  // 15: total porcentaje
  '<xf numFmtId="166" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>' +
  '</cellXfs>' +
  '</styleSheet>';

// ---------- Hojas ----------

function hojaMovimientos(catMap: Map<string, string>, ordenados: Movimiento[]): string {
  const filas: string[] = [
    filaXml(
      1,
      [
        celdaTexto(1, 0, 'Fecha', ESTILO.CAB_IZQ),
        celdaTexto(1, 1, 'Tipo', ESTILO.CAB_IZQ),
        celdaTexto(1, 2, 'Categoría', ESTILO.CAB_IZQ),
        celdaTexto(1, 3, 'Monto', ESTILO.CAB_DER),
        celdaTexto(1, 4, 'Nota', ESTILO.CAB_IZQ),
      ],
      24,
    ),
  ];

  let totalCentavos = 0;
  let r = 2;
  for (const m of ordenados) {
    const firmado = m.tipo === 'egreso' ? -m.monto : m.monto;
    totalCentavos += firmado;
    filas.push(
      filaXml(r, [
        celdaNumero(r, 0, fechaASerialExcel(m.fecha), ESTILO.FECHA),
        celdaTexto(r, 1, m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso', ESTILO.TEXTO),
        celdaTexto(r, 2, catMap.get(m.categoriaId) ?? 'Sin categoría', ESTILO.TEXTO),
        celdaNumero(r, 3, firmado / 100, m.tipo === 'ingreso' ? ESTILO.MONEDA_INGRESO : ESTILO.MONEDA_EGRESO),
        celdaTexto(r, 4, m.nota, ESTILO.TEXTO),
      ]),
    );
    r++;
  }

  const ultimaFilaDatos = ordenados.length + 1;
  let ultimaFila = ultimaFilaDatos;

  if (ordenados.length > 0) {
    const cantidad = ordenados.length;
    const etiqueta = cantidad === 1 ? '1 movimiento' : `${cantidad} movimientos`;
    filas.push(
      filaXml(
        r,
        [
          celdaTexto(r, 0, 'Total', ESTILO.TOTAL_TEXTO),
          celdaTexto(r, 1, '', ESTILO.TOTAL_TEXTO),
          celdaTexto(r, 2, etiqueta, ESTILO.TOTAL_TEXTO),
          celdaFormula(r, 3, `SUM(D2:D${ultimaFilaDatos})`, totalCentavos / 100, totalCentavos >= 0 ? ESTILO.TOTAL_INGRESO : ESTILO.TOTAL_EGRESO),
          celdaTexto(r, 4, '', ESTILO.TOTAL_TEXTO),
        ],
        22,
      ),
    );
    ultimaFila = r;
  }

  return construirHoja({
    anchos: [13, 12, 20, 16, 38],
    filas,
    ultimaCol0: 4,
    ultimaFila,
    activa: true,
    autoFilterRef: `A1:E${ultimaFilaDatos}`,
  });
}

function hojaResumenMensual(ordenados: Movimiento[]): string {
  const filas: string[] = [
    filaXml(
      1,
      [
        celdaTexto(1, 0, 'Mes', ESTILO.CAB_IZQ),
        celdaTexto(1, 1, 'Ingresos', ESTILO.CAB_DER),
        celdaTexto(1, 2, 'Egresos', ESTILO.CAB_DER),
        celdaTexto(1, 3, 'Balance', ESTILO.CAB_DER),
        celdaTexto(1, 4, 'Movimientos', ESTILO.CAB_DER),
      ],
      24,
    ),
  ];

  const meses = new Map<string, { ingresos: number; egresos: number; cantidad: number }>();
  for (const m of ordenados) {
    const clave = m.fecha.slice(0, 7);
    let acc = meses.get(clave);
    if (!acc) {
      acc = { ingresos: 0, egresos: 0, cantidad: 0 };
      meses.set(clave, acc);
    }
    if (m.tipo === 'ingreso') acc.ingresos += m.monto;
    else acc.egresos += m.monto;
    acc.cantidad++;
  }

  const claves = [...meses.keys()].sort();
  let totalIng = 0;
  let totalEgr = 0;
  let totalCant = 0;
  let r = 2;

  for (const clave of claves) {
    const acc = meses.get(clave)!;
    const [y, mm] = clave.split('-').map(Number);
    const balance = acc.ingresos - acc.egresos;
    totalIng += acc.ingresos;
    totalEgr += acc.egresos;
    totalCant += acc.cantidad;

    filas.push(
      filaXml(r, [
        celdaTexto(r, 0, nombreMes({ y, m: mm - 1 }), ESTILO.TEXTO),
        celdaNumero(r, 1, acc.ingresos / 100, ESTILO.MONEDA_INGRESO),
        celdaNumero(r, 2, acc.egresos / 100, ESTILO.MONEDA_EGRESO),
        celdaFormula(r, 3, `B${r}-C${r}`, balance / 100, balance >= 0 ? ESTILO.MONEDA_INGRESO : ESTILO.MONEDA_EGRESO),
        celdaNumero(r, 4, acc.cantidad, ESTILO.ENTERO),
      ]),
    );
    r++;
  }

  let ultimaFila = claves.length + 1;
  if (claves.length > 0) {
    const last = claves.length + 1;
    const totalBalance = totalIng - totalEgr;
    filas.push(
      filaXml(
        r,
        [
          celdaTexto(r, 0, 'Total', ESTILO.TOTAL_TEXTO),
          celdaFormula(r, 1, `SUM(B2:B${last})`, totalIng / 100, ESTILO.TOTAL_INGRESO),
          celdaFormula(r, 2, `SUM(C2:C${last})`, totalEgr / 100, ESTILO.TOTAL_EGRESO),
          celdaFormula(r, 3, `B${r}-C${r}`, totalBalance / 100, totalBalance >= 0 ? ESTILO.TOTAL_INGRESO : ESTILO.TOTAL_EGRESO),
          celdaFormula(r, 4, `SUM(E2:E${last})`, totalCant, ESTILO.TOTAL_ENTERO),
        ],
        22,
      ),
    );
    ultimaFila = r;
  }

  return construirHoja({
    anchos: [18, 16, 16, 16, 14],
    filas,
    ultimaCol0: 4,
    ultimaFila,
  });
}

function hojaPorCategoria(catMap: Map<string, string>, ordenados: Movimiento[]): string {
  const filas: string[] = [
    filaXml(
      1,
      [
        celdaTexto(1, 0, 'Tipo', ESTILO.CAB_IZQ),
        celdaTexto(1, 1, 'Categoría', ESTILO.CAB_IZQ),
        celdaTexto(1, 2, 'Cantidad', ESTILO.CAB_DER),
        celdaTexto(1, 3, 'Total', ESTILO.CAB_DER),
        celdaTexto(1, 4, '% del tipo', ESTILO.CAB_DER),
      ],
      24,
    ),
  ];

  const agrupar = (tipo: Tipo) => {
    const mapa = new Map<string, { nombre: string; cantidad: number; total: number }>();
    for (const m of ordenados) {
      if (m.tipo !== tipo) continue;
      let g = mapa.get(m.categoriaId);
      if (!g) {
        g = { nombre: catMap.get(m.categoriaId) ?? 'Sin categoría', cantidad: 0, total: 0 };
        mapa.set(m.categoriaId, g);
      }
      g.cantidad++;
      g.total += m.monto;
    }
    return [...mapa.values()].sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre));
  };

  let r = 2;
  const agregarBloque = (tipo: Tipo) => {
    const grupo = agrupar(tipo);
    if (grupo.length === 0) return;

    const esIngreso = tipo === 'ingreso';
    const filaInicio = r;
    const filaFin = r + grupo.length - 1;
    const filaSubtotal = filaFin + 1;
    const totalTipo = grupo.reduce((s, g) => s + g.total, 0);
    const cantidadTipo = grupo.reduce((s, g) => s + g.cantidad, 0);

    for (const g of grupo) {
      const pct = totalTipo > 0 ? g.total / totalTipo : 0;
      filas.push(
        filaXml(r, [
          celdaTexto(r, 0, esIngreso ? 'Ingreso' : 'Egreso', ESTILO.TEXTO),
          celdaTexto(r, 1, g.nombre, ESTILO.TEXTO),
          celdaNumero(r, 2, g.cantidad, ESTILO.ENTERO),
          celdaNumero(r, 3, g.total / 100, esIngreso ? ESTILO.MONEDA_INGRESO : ESTILO.MONEDA_EGRESO),
          celdaFormula(r, 4, `D${r}/$D$${filaSubtotal}`, pct, ESTILO.PORCENTAJE),
        ]),
      );
      r++;
    }

    filas.push(
      filaXml(
        filaSubtotal,
        [
          celdaTexto(filaSubtotal, 0, esIngreso ? 'Total Ingresos' : 'Total Egresos', ESTILO.TOTAL_TEXTO),
          celdaTexto(filaSubtotal, 1, '', ESTILO.TOTAL_TEXTO),
          celdaFormula(filaSubtotal, 2, `SUM(C${filaInicio}:C${filaFin})`, cantidadTipo, ESTILO.TOTAL_ENTERO),
          celdaFormula(
            filaSubtotal,
            3,
            `SUM(D${filaInicio}:D${filaFin})`,
            totalTipo / 100,
            esIngreso ? ESTILO.TOTAL_INGRESO : ESTILO.TOTAL_EGRESO,
          ),
          celdaNumero(filaSubtotal, 4, 1, ESTILO.TOTAL_PORCENTAJE),
        ],
        22,
      ),
    );
    r = filaSubtotal + 1;
  };

  agregarBloque('egreso');
  agregarBloque('ingreso');

  return construirHoja({
    anchos: [12, 22, 12, 16, 14],
    filas,
    ultimaCol0: 4,
    ultimaFila: Math.max(1, r - 1),
  });
}

// ---------- API pública ----------

export function generarExcel(categorias: Categoria[], movimientos: Movimiento[], ahora = new Date()): Uint8Array<ArrayBuffer> {
  const catMap = new Map(categorias.map((c) => [c.id, c.nombre]));
  const ordenados = [...movimientos].sort((a, b) => (a.fecha === b.fecha ? a.creado - b.creado : a.fecha < b.fecha ? -1 : 1));

  return crearZip(
    [
      { nombre: '[Content_Types].xml', datos: encoder.encode(CONTENT_TYPES_XML) },
      { nombre: '_rels/.rels', datos: encoder.encode(ROOT_RELS_XML) },
      { nombre: 'xl/workbook.xml', datos: encoder.encode(WORKBOOK_XML) },
      { nombre: 'xl/_rels/workbook.xml.rels', datos: encoder.encode(WORKBOOK_RELS_XML) },
      { nombre: 'xl/styles.xml', datos: encoder.encode(STYLES_XML) },
      { nombre: 'xl/worksheets/sheet1.xml', datos: encoder.encode(hojaMovimientos(catMap, ordenados)) },
      { nombre: 'xl/worksheets/sheet2.xml', datos: encoder.encode(hojaResumenMensual(ordenados)) },
      { nombre: 'xl/worksheets/sheet3.xml', datos: encoder.encode(hojaPorCategoria(catMap, ordenados)) },
    ],
    ahora,
  );
}

export function exportarExcel(categorias: Categoria[], movimientos: Movimiento[]): void {
  const bytes = generarExcel(categorias, movimientos);
  const url = URL.createObjectURL(new Blob([bytes], { type: MIME_XLSX }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `finanzas-${hoy()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
