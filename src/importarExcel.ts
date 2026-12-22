// Lector e importador puro de archivos Excel (.xlsx) y .csv sin dependencias externas.
import { COLORES } from './categorias';
import { normalizar, pad, uid } from './format';
import type { Categoria, Movimiento, Tipo } from './types';

export type ValorCelda = string | number | boolean | null;

export interface CeldaCruda {
  valor: ValorCelda;
  esFechaExcel?: boolean;
}

export interface HojaLeida {
  nombre: string;
  filas: CeldaCruda[][];
  date1904?: boolean;
}

export interface ArchivoPlanilla {
  nombreArchivo: string;
  hojas: HojaLeida[];
}

export type ModoImportacion = 'sumar' | 'reemplazar';

export interface MapeoColumnas {
  filaEncabezado: number; // índice 0-based en filas, o -1 si no hay fila de encabezados
  colFecha: number; // -1 si sin asignar
  modoMonto: 'unico' | 'separado';
  colMonto: number; // usado en modo 'unico'
  colTipo: number; // opcional en modo 'unico' (-1 = detectar por signo)
  tipoPorDefecto: Tipo; // cuando modo 'unico', sin colTipo y monto sin signo explícito
  colIngreso: number; // usado en modo 'separado'
  colEgreso: number; // usado en modo 'separado'
  colCategoria: number; // opcional (-1 = usar Otros)
  colNota: number; // opcional (-1 = vacía)
}

export interface FilaMuestra {
  fecha: string;
  tipo: Tipo;
  categoria: string;
  monto: number;
  nota: string;
}

export interface ResultadoImportacion {
  movimientos: Movimiento[];
  nuevasCategorias: Categoria[];
  omitidas: number;
  muestra: FilaMuestra[];
}

const MS_POR_DIA = 86_400_000;
const EPOCA_1900_UTC = Date.UTC(1899, 11, 30);
const EPOCA_1904_UTC = Date.UTC(1904, 0, 1);

const decoderUtf8 = new TextDecoder('utf-8');
const decoderUtf8Estricto = new TextDecoder('utf-8', { fatal: true });
const decoderWin1252 = new TextDecoder('windows-1252');

// ---------- Lector ZIP (STORE + DEFLATE desde Central Directory) ----------

function esExcelAntiguo(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  );
}

function esFirmaZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06))
  );
}

async function descomprimirDeflateRaw(comprimido: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Tu navegador no permite leer archivos .xlsx comprimidos. Probá guardarlo como .csv.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copia = new Uint8Array(new ArrayBuffer(comprimido.byteLength));
  copia.set(comprimido);
  const escritura = writer.write(copia).then(() => writer.close());

  const reader = ds.readable.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        trozos.push(value);
        total += value.byteLength;
      }
    }
    await escritura;
  } catch {
    throw new Error('No se pudo descomprimir el archivo .xlsx. Verificá que no esté dañado.');
  }

  const salida = new Uint8Array(total);
  let pos = 0;
  for (const t of trozos) {
    salida.set(t, pos);
    pos += t.byteLength;
  }
  return salida;
}

function normalizarRutaZip(ruta: string): string {
  return ruta.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
}

function resolverRutaRelativa(base: string, target: string): string {
  if (target.startsWith('/')) return normalizarRutaZip(target);
  const partes = base.replace(/\\/g, '/').split('/').filter(Boolean);
  for (const seg of target.replace(/\\/g, '/').split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') partes.pop();
    else partes.push(seg);
  }
  return partes.join('/').toLowerCase();
}

async function leerZip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocdPos = -1;
  const minPos = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('El archivo .xlsx no tiene un formato ZIP válido.');
  }

  const totalEntradas = view.getUint16(eocdPos + 10, true);
  let cdPos = view.getUint32(eocdPos + 16, true);
  const entradas = new Map<string, Uint8Array>();

  for (let i = 0; i < totalEntradas; i++) {
    if (cdPos + 46 > bytes.length || view.getUint32(cdPos, true) !== 0x02014b50) {
      throw new Error('El archivo .xlsx está dañado.');
    }
    const method = view.getUint16(cdPos + 10, true);
    const compSize = view.getUint32(cdPos + 20, true);
    const nameLen = view.getUint16(cdPos + 28, true);
    const extraLen = view.getUint16(cdPos + 30, true);
    const commentLen = view.getUint16(cdPos + 32, true);
    const localOffset = view.getUint32(cdPos + 42, true);
    const nombre = decoderUtf8.decode(bytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
    cdPos += 46 + nameLen + extraLen + commentLen;

    if (nombre.endsWith('/')) continue;
    if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error('El archivo .xlsx está dañado.');
    }
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    if (dataStart + compSize > bytes.length) {
      throw new Error('El archivo .xlsx está truncado o dañado.');
    }
    const crudo = bytes.subarray(dataStart, dataStart + compSize);
    const ruta = normalizarRutaZip(nombre);
    if (method === 0) {
      entradas.set(ruta, crudo);
    } else if (method === 8) {
      entradas.set(ruta, await descomprimirDeflateRaw(crudo));
    }
  }

  return entradas;
}

// ---------- Helpers XML (tolerantes a prefijos de namespace) ----------

function decodificarXml(s: string): string {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function obtenerAtributo(attrs: string, nombre: string): string | undefined {
  const re = new RegExp(`(?:^|\\s)${nombre.replace(':', '\\:')}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(attrs);
  if (!m) return undefined;
  return decodificarXml(m[1] ?? m[2] ?? '');
}

function extraerTextosT(fragmento: string): string {
  const re = /<(?:[A-Za-z_][\w.-]*:)?t(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?t>)/g;
  let salida = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(fragmento)) !== null) {
    if (m[1] !== undefined) salida += decodificarXml(m[1]);
  }
  return salida;
}

function extraerTagValor(fragmento: string, tag: string): string | undefined {
  const re = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?${tag}>`);
  const m = re.exec(fragmento);
  return m ? decodificarXml(m[1]) : undefined;
}

function letrasAColumna(letras: string): number {
  let n = 0;
  for (let i = 0; i < letras.length; i++) {
    n = n * 26 + (letras.charCodeAt(i) - 64);
  }
  return n - 1;
}

function parsearSharedStrings(xml: string): string[] {
  const res: string[] = [];
  const reSi = /<(?:[A-Za-z_][\w.-]*:)?si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?si>)/g;
  let m: RegExpExecArray | null;
  while ((m = reSi.exec(xml)) !== null) {
    const cuerpo = m[1];
    if (!cuerpo) {
      res.push('');
      continue;
    }
    const sinFonetico = cuerpo.replace(/<(?:[A-Za-z_][\w.-]*:)?rPh(?:\s[^>]*)?>[\s\S]*?<\/(?:[A-Za-z_][\w.-]*:)?rPh>/g, '');
    res.push(extraerTextosT(sinFonetico));
  }
  return res;
}

function esNumFmtFechaEstandar(id: number): boolean {
  return (
    (id >= 14 && id <= 22) ||
    (id >= 27 && id <= 36) ||
    (id >= 45 && id <= 47) ||
    (id >= 50 && id <= 58) ||
    (id >= 71 && id <= 81)
  );
}

function esFormatCodeFecha(code: string): boolean {
  const limpio = code
    .replace(/\\./g, '')
    .replace(/"[^"]*"/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\b(?:am\/pm|a\/p)\b/gi, '')
    .toLowerCase();
  if (/[yd]/.test(limpio)) return true;
  if (/m/.test(limpio) && /[\/.-]/.test(limpio)) return true;
  return false;
}

function parsearEstilosFecha(xml: string): boolean[] {
  const customFmt = new Map<number, string>();
  const reFmt = /<(?:[A-Za-z_][\w.-]*:)?numFmt\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = reFmt.exec(xml)) !== null) {
    const idStr = obtenerAtributo(m[1], 'numFmtId');
    const code = obtenerAtributo(m[1], 'formatCode');
    if (idStr && code !== undefined) {
      const id = Number(idStr);
      if (Number.isFinite(id)) customFmt.set(id, code);
    }
  }

  const bloqueXfs = /<(?:[A-Za-z_][\w.-]*:)?cellXfs(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?cellXfs>/.exec(xml);
  if (!bloqueXfs) return [];

  const estilos: boolean[] = [];
  const reXf = /<(?:[A-Za-z_][\w.-]*:)?xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/(?:[A-Za-z_][\w.-]*:)?xf>)/g;
  while ((m = reXf.exec(bloqueXfs[1])) !== null) {
    const idStr = obtenerAtributo(m[1], 'numFmtId');
    const id = idStr ? Number(idStr) : 0;
    const code = customFmt.get(id);
    const esFecha = esNumFmtFechaEstandar(id) || (code !== undefined && esFormatCodeFecha(code));
    estilos.push(esFecha);
  }
  return estilos;
}

function parsearWorkbookRels(xml: string): Map<string, string> {
  const rels = new Map<string, string>();
  const re = /<(?:[A-Za-z_][\w.-]*:)?Relationship\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const id = obtenerAtributo(m[1], 'Id');
    const target = obtenerAtributo(m[1], 'Target');
    if (id && target) {
      rels.set(id, resolverRutaRelativa('xl', target));
    }
  }
  return rels;
}

function parsearWorkbook(xml: string): { date1904: boolean; hojas: { nombre: string; rId: string }[] } {
  let date1904 = false;
  const pr = /<(?:[A-Za-z_][\w.-]*:)?workbookPr\b([^>]*?)\/?>/.exec(xml);
  if (pr) {
    const attr = obtenerAtributo(pr[1], 'date1904');
    date1904 = attr === '1' || attr === 'true';
  }

  const hojas: { nombre: string; rId: string }[] = [];
  const re = /<(?:[A-Za-z_][\w.-]*:)?sheet\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    const nombre = obtenerAtributo(m[1], 'name') ?? '';
    const rId = obtenerAtributo(m[1], 'r:id') ?? obtenerAtributo(m[1], 'id') ?? '';
    if (nombre && rId) hojas.push({ nombre, rId });
  }
  return { date1904, hojas };
}

function esFilaVacia(fila: CeldaCruda[]): boolean {
  return fila.every((c) => c.valor === null || (typeof c.valor === 'string' && c.valor.trim() === ''));
}

function parsearWorksheet(xml: string, sharedStrings: string[], estilosFecha: boolean[]): CeldaCruda[][] {
  const filas: CeldaCruda[][] = [];
  const reRow = /<(?:[A-Za-z_][\w.-]*:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?row>)/g;
  const reCell = /<(?:[A-Za-z_][\w.-]*:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?c>)/g;

  let mRow: RegExpExecArray | null;
  while ((mRow = reRow.exec(xml)) !== null) {
    const cuerpoFila = mRow[2];
    if (!cuerpoFila) {
      filas.push([]);
      continue;
    }

    const rFilaStr = obtenerAtributo(mRow[1], 'r');
    const idxFila = rFilaStr ? Number(rFilaStr) - 1 : filas.length;
    while (filas.length < idxFila) filas.push([]);

    const celdas: CeldaCruda[] = [];
    let colSeq = 0;
    reCell.lastIndex = 0;
    let mCell: RegExpExecArray | null;
    while ((mCell = reCell.exec(cuerpoFila)) !== null) {
      const attrs = mCell[1];
      const cuerpoCelda = mCell[2] ?? '';
      const ref = obtenerAtributo(attrs, 'r');
      let col = colSeq;
      if (ref) {
        const mr = /^([A-Za-z]+)\d+$/.exec(ref);
        if (mr) col = letrasAColumna(mr[1].toUpperCase());
      }
      colSeq = col + 1;
      while (celdas.length < col) celdas.push({ valor: null });

      const tipo = obtenerAtributo(attrs, 't');
      const estiloIdx = Number(obtenerAtributo(attrs, 's') ?? '0');

      let celda: CeldaCruda = { valor: null };
      if (tipo === 's') {
        const v = extraerTagValor(cuerpoCelda, 'v');
        const idx = v !== undefined ? Number(v) : Number.NaN;
        celda = { valor: Number.isInteger(idx) && idx >= 0 ? (sharedStrings[idx] ?? '') : null };
      } else if (tipo === 'inlineStr') {
        const isMatch = /<(?:[A-Za-z_][\w.-]*:)?is(?:\s[^>]*)?>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?is>/.exec(cuerpoCelda);
        celda = { valor: isMatch ? extraerTextosT(isMatch[1]) : '' };
      } else if (tipo === 'str' || tipo === 'd') {
        const v = extraerTagValor(cuerpoCelda, 'v');
        celda = { valor: v ?? null };
      } else if (tipo === 'b') {
        const v = extraerTagValor(cuerpoCelda, 'v');
        celda = { valor: v === '1' };
      } else if (tipo === 'e') {
        celda = { valor: null };
      } else {
        const v = extraerTagValor(cuerpoCelda, 'v');
        if (v !== undefined && v.trim() !== '') {
          const n = Number(v);
          if (Number.isFinite(n)) {
            celda = { valor: n, esFechaExcel: estilosFecha[estiloIdx] === true };
          } else {
            celda = { valor: v };
          }
        }
      }
      celdas[col] = celda;
    }

    filas[idxFila] = celdas;
  }

  while (filas.length > 0 && esFilaVacia(filas[filas.length - 1])) {
    filas.pop();
  }
  return filas;
}

async function parsearXlsx(nombreArchivo: string, bytes: Uint8Array): Promise<ArchivoPlanilla> {
  const zip = await leerZip(bytes);
  const wbBytes = zip.get('xl/workbook.xml');
  if (!wbBytes) {
    throw new Error('El archivo no parece ser un Excel (.xlsx) válido.');
  }
  const { date1904, hojas: defsHojas } = parsearWorkbook(decoderUtf8.decode(wbBytes));
  const relsBytes = zip.get('xl/_rels/workbook.xml.rels');
  const rels = relsBytes ? parsearWorkbookRels(decoderUtf8.decode(relsBytes)) : new Map<string, string>();
  const ssBytes = zip.get('xl/sharedstrings.xml');
  const sharedStrings = ssBytes ? parsearSharedStrings(decoderUtf8.decode(ssBytes)) : [];
  const stylesBytes = zip.get('xl/styles.xml');
  const estilosFecha = stylesBytes ? parsearEstilosFecha(decoderUtf8.decode(stylesBytes)) : [];

  const hojas: HojaLeida[] = [];
  for (const def of defsHojas) {
    const ruta = rels.get(def.rId);
    const wsBytes = ruta ? zip.get(ruta) : undefined;
    if (!wsBytes) continue;
    const filas = parsearWorksheet(decoderUtf8.decode(wsBytes), sharedStrings, estilosFecha);
    hojas.push({ nombre: def.nombre, filas, date1904 });
  }

  if (hojas.length === 0 || hojas.every((h) => h.filas.length === 0)) {
    throw new Error('El archivo no tiene filas con datos para importar.');
  }
  return { nombreArchivo, hojas };
}

// ---------- Parser CSV (UTF-8 / Windows-1252, autodetección de delimitador, RFC 4180) ----------

function decodificarTextoCsv(bytes: Uint8Array): string {
  try {
    return decoderUtf8Estricto.decode(bytes);
  } catch {
    return decoderWin1252.decode(bytes);
  }
}

function detectarDelimitadorCsv(texto: string): ';' | ',' | '\t' {
  const conteos = { ';': 0, ',': 0, '\t': 0 };
  let enComillas = false;
  let lineas = 0;

  for (let i = 0; i < texto.length && lineas < 10; i++) {
    const ch = texto[i];
    if (ch === '"') {
      if (enComillas && texto[i + 1] === '"') i++;
      else enComillas = !enComillas;
    } else if (!enComillas) {
      if (ch === ';' || ch === ',' || ch === '\t') conteos[ch]++;
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        lineas++;
      }
    }
  }

  if (conteos[';'] >= conteos[','] && conteos[';'] >= conteos['\t'] && conteos[';'] > 0) return ';';
  if (conteos[','] >= conteos['\t'] && conteos[','] > 0) return ',';
  if (conteos['\t'] > 0) return '\t';
  return ';';
}

function parsearCsv(nombreArchivo: string, bytes: Uint8Array): ArchivoPlanilla {
  const texto = decodificarTextoCsv(bytes).replace(/^\uFEFF/, '');
  if (!texto.trim()) {
    throw new Error('El archivo no tiene filas con datos para importar.');
  }
  const delim = detectarDelimitadorCsv(texto);
  const filas: CeldaCruda[][] = [];
  let filaActual: CeldaCruda[] = [];
  let campo = '';
  let enComillas = false;

  const empujarCampo = () => {
    filaActual.push({ valor: campo });
    campo = '';
  };
  const empujarFila = () => {
    empujarCampo();
    filas.push(filaActual);
    filaActual = [];
  };

  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (enComillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        campo += ch;
      }
    } else if (ch === '"' && campo === '') {
      enComillas = true;
    } else if (ch === delim) {
      empujarCampo();
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      empujarFila();
    } else {
      campo += ch;
    }
  }
  if (campo !== '' || filaActual.length > 0) empujarFila();

  while (filas.length > 0 && esFilaVacia(filas[filas.length - 1])) {
    filas.pop();
  }
  if (filas.length === 0) {
    throw new Error('El archivo no tiene filas con datos para importar.');
  }
  return { nombreArchivo, hojas: [{ nombre: 'Datos', filas }] };
}

// ---------- API principal de lectura ----------

export async function leerArchivoPlanilla(nombre: string, buffer: ArrayBuffer): Promise<ArchivoPlanilla> {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    throw new Error('El archivo está vacío.');
  }
  if (esExcelAntiguo(bytes)) {
    throw new Error('Este archivo es un Excel antiguo (.xls). Guardalo como .xlsx o .csv desde Excel o Google Sheets y volvé a intentarlo.');
  }
  const lower = nombre.toLowerCase();
  if (esFirmaZip(bytes) || lower.endsWith('.xlsx')) {
    return parsearXlsx(nombre, bytes);
  }
  return parsearCsv(nombre, bytes);
}

// ---------- Parsers de fecha, monto y tipo ----------

const MESES_TEXTO: Record<string, number> = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, setiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12,
};

function validarYFormatearFecha(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2199 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function normalizarAnio2(y: number): number {
  if (y >= 100) return y;
  return y <= 69 ? 2000 + y : 1900 + y;
}

export function parsearFechaCelda(celda: CeldaCruda, date1904 = false): string | null {
  if (celda.valor === null || typeof celda.valor === 'boolean') return null;

  if (typeof celda.valor === 'number') {
    const n = celda.valor;
    if (!Number.isFinite(n)) return null;
    if (!celda.esFechaExcel && (n < 20000 || n > 80000)) return null;
    const epoca = date1904 ? EPOCA_1904_UTC : EPOCA_1900_UTC;
    const dt = new Date(epoca + Math.floor(n) * MS_POR_DIA);
    return validarYFormatearFecha(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  const s = celda.valor.trim();
  if (!s) return null;

  // ISO: YYYY-MM-DD (opcional hora)
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return validarYFormatearFecha(Number(m[1]), Number(m[2]), Number(m[3]));

  // DD/MM/YYYY o DD/MM/YY (opcional hora)
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s+.*)?$/.exec(s);
  if (m) return validarYFormatearFecha(normalizarAnio2(Number(m[3])), Number(m[2]), Number(m[1]));

  // Texto con mes: "15 abr 2026", "15-may-2026", "15 de abril de 2026"
  const norm = normalizar(s).replace(/\bde\b/g, ' ');
  m = /^(\d{1,2})[\s/.-]+([a-z]+)\.?(?:[\s/.-]+(\d{2}|\d{4}))?(?:\s+.*)?$/.exec(norm);
  if (m) {
    const mes = MESES_TEXTO[m[2]];
    if (mes) {
      const y = m[3] ? normalizarAnio2(Number(m[3])) : new Date().getFullYear();
      return validarYFormatearFecha(y, mes, Number(m[1]));
    }
  }

  return null;
}

export function parsearMontoCelda(celda: CeldaCruda): { centavos: number; signo: 1 | -1; explicito: boolean } | null {
  if (celda.valor === null || typeof celda.valor === 'boolean') return null;

  if (typeof celda.valor === 'number') {
    const n = celda.valor;
    if (!Number.isFinite(n) || n === 0) return null;
    const centavos = Math.round(Math.abs(n) * 100);
    if (!Number.isSafeInteger(centavos) || centavos <= 0) return null;
    return { centavos, signo: n < 0 ? -1 : 1, explicito: n < 0 };
  }

  let s = celda.valor.trim();
  if (!s) return null;

  let negativo = false;
  let explicito = false;

  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    explicito = true;
    s = s.slice(1, -1).trim();
  }
  if (/[-−]/.test(s)) {
    negativo = true;
    explicito = true;
  } else if (/\+/.test(s)) {
    explicito = true;
  }

  const limpio = s.replace(/[^\d.,]/g, '');
  if (!limpio) return null;

  const tieneComa = limpio.includes(',');
  const tienePunto = limpio.includes('.');
  let normalizado = '';

  if (tieneComa && tienePunto) {
    const ultComa = limpio.lastIndexOf(',');
    const ultPunto = limpio.lastIndexOf('.');
    if (ultComa > ultPunto) {
      // Estilo es-AR: 1.234,56
      normalizado = limpio.replace(/\./g, '').replace(',', '.');
    } else {
      // Estilo en-US: 1,234.56
      normalizado = limpio.replace(/,/g, '');
    }
  } else if (tieneComa) {
    const partes = limpio.split(',');
    if (partes.length === 2 && partes[1].length >= 1 && partes[1].length <= 2) {
      normalizado = `${partes[0]}.${partes[1]}`;
    } else {
      normalizado = limpio.replace(/,/g, '');
    }
  } else if (tienePunto) {
    const partes = limpio.split('.');
    if (partes.length === 2 && partes[1].length >= 1 && partes[1].length <= 2) {
      normalizado = limpio;
    } else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
      normalizado = limpio.replace(/\./g, '');
    } else {
      normalizado = limpio;
    }
  } else {
    normalizado = limpio;
  }

  const valor = Number(normalizado);
  if (!Number.isFinite(valor) || valor === 0) return null;
  const centavos = Math.round(Math.abs(valor) * 100);
  if (!Number.isSafeInteger(centavos) || centavos <= 0) return null;

  return { centavos, signo: negativo ? -1 : 1, explicito };
}

const TIPOS_INGRESO = new Set([
  'ingreso', 'ingresos', 'entrada', 'credito', 'haber', 'cobro', 'deposito', 'abono', 'income', 'in', '+',
]);
const TIPOS_EGRESO = new Set([
  'egreso', 'egresos', 'gasto', 'gastos', 'salida', 'debito', 'debe', 'pago', 'compra', 'retiro', 'expense', 'out', '-',
]);

function parsearTipoTexto(valor: ValorCelda): Tipo | null {
  if (typeof valor !== 'string') return null;
  const n = normalizar(valor);
  if (!n) return null;
  if (TIPOS_INGRESO.has(n)) return 'ingreso';
  if (TIPOS_EGRESO.has(n)) return 'egreso';
  return null;
}

// ---------- Detección automática de hoja y columnas ----------

function textoCelda(celda?: CeldaCruda): string {
  if (!celda || celda.valor === null || typeof celda.valor === 'boolean') return '';
  return String(celda.valor).trim();
}

function esEncabezadoFecha(n: string): boolean {
  return /^(fecha|date|dia|fecha operacion|fecha movimiento)$/.test(n) || n.includes('fecha') || n.includes('date');
}
function esEncabezadoMonto(n: string): boolean {
  return /^(monto|importe|valor|amount|precio|total|cantidad)$/.test(n) || n.includes('monto') || n.includes('importe') || n.includes('amount');
}
function esEncabezadoTipo(n: string): boolean {
  return /^(tipo|type|movimiento|clase|operacion)$/.test(n);
}
function esEncabezadoIngreso(n: string): boolean {
  return /^(ingreso|ingresos|haber|credito|entrada|entradas|income)$/.test(n) || n.startsWith('ingreso');
}
function esEncabezadoEgreso(n: string): boolean {
  return /^(egreso|egresos|gasto|gastos|debe|debito|salida|salidas|expense)$/.test(n) || n.startsWith('egreso') || n.startsWith('gasto');
}
function esEncabezadoCategoria(n: string): boolean {
  return /^(categoria|rubro|category|etiqueta)$/.test(n) || n.includes('categoria') || n.includes('rubro') || n.includes('category');
}
function esEncabezadoNota(n: string): boolean {
  return /^(nota|notas|descripcion|concepto|detalle|memo|observacion|observaciones|comentario|note|description)$/.test(n) ||
    n.includes('descrip') || n.includes('concepto') || n.includes('detalle') || n.includes('nota') || n.includes('observ');
}

function prioridadEncabezadoMonto(n: string): number {
  if (/^(monto|importe|valor|amount|precio)$/.test(n)) return 3;
  if (n.includes('monto') || n.includes('importe') || n.includes('amount')) return 2;
  if (/^(total|cantidad)$/.test(n)) return 1;
  return 0;
}

export function elegirHojaInicial(hojas: HojaLeida[]): number {
  if (hojas.length <= 1) return 0;

  const preferidas = new Set(['movimientos', 'transacciones', 'registros', 'operaciones', 'gastos', 'datos', 'detalle']);
  for (let i = 0; i < hojas.length; i++) {
    const n = normalizar(hojas[i].nombre);
    if (preferidas.has(n) && hojas[i].filas.length > 0) return i;
  }

  for (let i = 0; i < hojas.length; i++) {
    const n = normalizar(hojas[i].nombre);
    if (n.includes('resumen') || n.includes('categoria')) continue;
    const m = detectarMapeo(hojas[i].filas, hojas[i].date1904);
    if (m.colFecha >= 0 && (m.colMonto >= 0 || m.colIngreso >= 0 || m.colEgreso >= 0)) return i;
  }

  const primeraNoVacia = hojas.findIndex((h) => h.filas.length > 0);
  return primeraNoVacia >= 0 ? primeraNoVacia : 0;
}

export function cantidadColumnas(filas: CeldaCruda[][]): number {
  let max = 0;
  for (const f of filas) {
    if (f.length > max) max = f.length;
  }
  return max;
}

export function detectarMapeo(filas: CeldaCruda[][], date1904 = false): MapeoColumnas {
  const numCols = cantidadColumnas(filas);
  const res: MapeoColumnas = {
    filaEncabezado: -1,
    colFecha: -1,
    modoMonto: 'unico',
    colMonto: -1,
    colTipo: -1,
    tipoPorDefecto: 'egreso',
    colIngreso: -1,
    colEgreso: -1,
    colCategoria: -1,
    colNota: -1,
  };

  if (filas.length === 0 || numCols === 0) return res;

  // Buscar mejor fila de encabezados dentro de las primeras 10 filas no vacías
  let mejorFila = -1;
  let mejorScore = 0;
  let revisadas = 0;

  for (let r = 0; r < filas.length && revisadas < 10; r++) {
    if (esFilaVacia(filas[r])) continue;
    revisadas++;
    let score = 0;
    let textos = 0;
    for (const c of filas[r]) {
      const txt = textoCelda(c);
      if (!txt) continue;
      if (typeof c.valor === 'string') textos++;
      const n = normalizar(txt);
      if (esEncabezadoFecha(n)) score += 3;
      else if (esEncabezadoMonto(n)) score += 3;
      else if (esEncabezadoIngreso(n) || esEncabezadoEgreso(n)) score += 3;
      else if (esEncabezadoTipo(n) || esEncabezadoCategoria(n) || esEncabezadoNota(n)) score += 2;
    }
    if (textos > 0 && score > mejorScore) {
      mejorScore = score;
      mejorFila = r;
    }
  }

  if (mejorFila >= 0 && mejorScore >= 3) {
    res.filaEncabezado = mejorFila;
    let mejorPrioridadMonto = 0;
    const header = filas[mejorFila];
    for (let c = 0; c < header.length; c++) {
      const n = normalizar(textoCelda(header[c]));
      if (!n) continue;
      if (res.colFecha < 0 && esEncabezadoFecha(n)) res.colFecha = c;
      else if (res.colIngreso < 0 && esEncabezadoIngreso(n)) res.colIngreso = c;
      else if (res.colEgreso < 0 && esEncabezadoEgreso(n)) res.colEgreso = c;
      else if (res.colTipo < 0 && esEncabezadoTipo(n)) res.colTipo = c;
      else if (res.colCategoria < 0 && esEncabezadoCategoria(n)) res.colCategoria = c;
      else if (res.colNota < 0 && esEncabezadoNota(n)) res.colNota = c;
      else if (esEncabezadoMonto(n)) {
        const p = prioridadEncabezadoMonto(n);
        if (p > mejorPrioridadMonto) {
          mejorPrioridadMonto = p;
          res.colMonto = c;
        }
      }
    }
  }

  const filasDatos = filas.slice(res.filaEncabezado + 1).filter((f) => !esFilaVacia(f)).slice(0, 30);

  // Modo separado si hay columnas distintas de ingreso y egreso
  if (res.colIngreso >= 0 && res.colEgreso >= 0 && res.colIngreso !== res.colEgreso) {
    const hayValores = filasDatos.some(
      (f) =>
        (f[res.colIngreso] && parsearMontoCelda(f[res.colIngreso]) !== null) ||
        (f[res.colEgreso] && parsearMontoCelda(f[res.colEgreso]) !== null),
    );
    if (res.colMonto < 0 || hayValores) {
      res.modoMonto = 'separado';
    }
  }

  // Inferencia por contenido si faltó Fecha o Monto
  if (res.colFecha < 0 && filasDatos.length > 0) {
    let mejorCol = -1;
    let mejorHits = 0;
    for (let c = 0; c < numCols; c++) {
      let hits = 0;
      for (const f of filasDatos) {
        if (f[c] && parsearFechaCelda(f[c], date1904) !== null) hits++;
      }
      if (hits > mejorHits) {
        mejorHits = hits;
        mejorCol = c;
      }
    }
    if (mejorHits > 0) res.colFecha = mejorCol;
  }

  if (res.modoMonto === 'unico' && res.colMonto < 0 && filasDatos.length > 0) {
    let mejorCol = -1;
    let mejorHits = 0;
    for (let c = 0; c < numCols; c++) {
      if (c === res.colFecha || c === res.colTipo || c === res.colCategoria || c === res.colNota) continue;
      let hits = 0;
      for (const f of filasDatos) {
        const cel = f[c];
        if (!cel) continue;
        // Evitar confundir un serial de fecha con un monto
        if (cel.esFechaExcel) continue;
        if (parsearMontoCelda(cel) !== null) hits++;
      }
      if (hits > mejorHits) {
        mejorHits = hits;
        mejorCol = c;
      }
    }
    if (mejorHits > 0) res.colMonto = mejorCol;
  }

  // Si es monto único sin columna de tipo, elegir tipo por defecto según haya signos negativos
  if (res.modoMonto === 'unico' && res.colTipo < 0 && res.colMonto >= 0) {
    const hayNegativo = filasDatos.some((f) => {
      const cel = f[res.colMonto];
      const parsed = cel ? parsearMontoCelda(cel) : null;
      return parsed !== null && parsed.signo < 0;
    });
    res.tipoPorDefecto = hayNegativo ? 'ingreso' : 'egreso';
  }

  return res;
}

// ---------- Construcción de movimientos y categorías ----------

export function construirImportacion(
  filas: CeldaCruda[][],
  mapeo: MapeoColumnas,
  categoriasExistentes: Categoria[],
  date1904 = false,
): ResultadoImportacion {
  const movimientos: Movimiento[] = [];
  const nuevasCategorias: Categoria[] = [];
  const muestra: FilaMuestra[] = [];
  let omitidas = 0;

  if (mapeo.colFecha < 0) return { movimientos, nuevasCategorias, omitidas, muestra };
  if (mapeo.modoMonto === 'unico' && mapeo.colMonto < 0) return { movimientos, nuevasCategorias, omitidas, muestra };
  if (mapeo.modoMonto === 'separado' && mapeo.colIngreso < 0 && mapeo.colEgreso < 0) {
    return { movimientos, nuevasCategorias, omitidas, muestra };
  }

  const porTipoYNombre = new Map<string, Categoria>();
  const ordenSiguiente: Record<Tipo, number> = { egreso: 0, ingreso: 0 };

  for (const c of categoriasExistentes) {
    porTipoYNombre.set(`${c.tipo}:${normalizar(c.nombre)}`, c);
    if (c.orden + 1 > ordenSiguiente[c.tipo]) ordenSiguiente[c.tipo] = c.orden + 1;
  }

  const resolverCategoria = (tipo: Tipo, nombreCrudo: string): Categoria => {
    const limpio = nombreCrudo.trim();
    const norm = normalizar(limpio);
    const usarOtros = !limpio || norm === 'sin categoria';

    if (!usarOtros) {
      const clave = `${tipo}:${norm}`;
      const existente = porTipoYNombre.get(clave);
      if (existente) return existente;

      const nueva: Categoria = {
        id: uid(),
        tipo,
        nombre: limpio.slice(0, 24),
        icono: 'otros',
        color: COLORES[(porTipoYNombre.size * 3) % COLORES.length],
        orden: ordenSiguiente[tipo]++,
      };
      porTipoYNombre.set(clave, nueva);
      nuevasCategorias.push(nueva);
      return nueva;
    }

    const otros = porTipoYNombre.get(`${tipo}:otros`);
    if (otros) return otros;

    const primera = categoriasExistentes.find((c) => c.tipo === tipo) ?? nuevasCategorias.find((c) => c.tipo === tipo);
    if (primera) return primera;

    const creada: Categoria = {
      id: uid(),
      tipo,
      nombre: 'Otros',
      icono: 'otros',
      color: '#64748B',
      orden: ordenSiguiente[tipo]++,
    };
    porTipoYNombre.set(`${tipo}:otros`, creada);
    nuevasCategorias.push(creada);
    return creada;
  };

  const ahora = Date.now();
  const inicio = Math.max(0, mapeo.filaEncabezado + 1);

  for (let r = inicio; r < filas.length; r++) {
    const fila = filas[r];
    if (!fila || esFilaVacia(fila)) continue;

    const celFecha = fila[mapeo.colFecha];
    const fecha = celFecha ? parsearFechaCelda(celFecha, date1904) : null;
    if (!fecha) {
      omitidas++;
      continue;
    }

    const nota = mapeo.colNota >= 0 ? textoCelda(fila[mapeo.colNota]).slice(0, 120) : '';
    const catNombre = mapeo.colCategoria >= 0 ? textoCelda(fila[mapeo.colCategoria]) : '';

    const agregar = (tipo: Tipo, centavos: number) => {
      const cat = resolverCategoria(tipo, catNombre);
      const ts = ahora + movimientos.length;
      movimientos.push({
        id: uid(),
        tipo,
        monto: centavos,
        categoriaId: cat.id,
        fecha,
        nota,
        creado: ts,
        editado: ts,
      });
      if (muestra.length < 4) {
        muestra.push({ fecha, tipo, categoria: cat.nombre, monto: centavos, nota });
      }
    };

    if (mapeo.modoMonto === 'separado') {
      let agrego = false;
      if (mapeo.colIngreso >= 0 && fila[mapeo.colIngreso]) {
        const ing = parsearMontoCelda(fila[mapeo.colIngreso]);
        if (ing) {
          agregar('ingreso', ing.centavos);
          agrego = true;
        }
      }
      if (mapeo.colEgreso >= 0 && fila[mapeo.colEgreso]) {
        const egr = parsearMontoCelda(fila[mapeo.colEgreso]);
        if (egr) {
          agregar('egreso', egr.centavos);
          agrego = true;
        }
      }
      if (!agrego) omitidas++;
    } else {
      const celMonto = fila[mapeo.colMonto];
      const monto = celMonto ? parsearMontoCelda(celMonto) : null;
      if (!monto) {
        omitidas++;
        continue;
      }
      let tipo: Tipo | null = null;
      if (mapeo.colTipo >= 0 && fila[mapeo.colTipo]) {
        tipo = parsearTipoTexto(fila[mapeo.colTipo].valor);
      }
      if (!tipo) {
        tipo = monto.explicito ? (monto.signo < 0 ? 'egreso' : 'ingreso') : mapeo.tipoPorDefecto;
      }
      agregar(tipo, monto.centavos);
    }
  }

  return { movimientos, nuevasCategorias, omitidas, muestra };
}
