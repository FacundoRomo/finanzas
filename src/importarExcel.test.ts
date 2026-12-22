import { describe, expect, it } from 'vitest';
import { generarCSV } from './backup';
import { generarExcel } from './excel';
import {
  construirImportacion,
  detectarMapeo,
  elegirHojaInicial,
  leerArchivoPlanilla,
  parsearFechaCelda,
  parsearMontoCelda,
} from './importarExcel';
import type { Categoria, Movimiento } from './types';

const encoder = new TextEncoder();

// ---------- Helper mínimo para crear ZIPs DEFLATE reales en tests ----------

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(d: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = TABLA_CRC[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function comprimirDeflateRaw(datos: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  const copia = new Uint8Array(new ArrayBuffer(datos.byteLength));
  copia.set(datos);
  const escritura = w.write(copia).then(() => w.close());
  const r = cs.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await r.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await escritura;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.byteLength;
  }
  return out;
}

async function crearZipDeflate(archivos: Record<string, string>, dataDescriptor = false): Promise<ArrayBuffer> {
  const partes: Uint8Array[] = [];
  const directorio: Uint8Array[] = [];
  let offset = 0;

  for (const [nombre, contenido] of Object.entries(archivos)) {
    const nombreBytes = encoder.encode(nombre);
    const crudo = encoder.encode(contenido);
    const comp = await comprimirDeflateRaw(crudo);
    const crc = crc32(crudo);
    const flags = 0x0800 | (dataDescriptor ? 0x0008 : 0);

    const local = new Uint8Array(30 + nombreBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, flags, true);
    lv.setUint16(8, 8, true); // DEFLATE
    lv.setUint32(14, dataDescriptor ? 0 : crc, true);
    lv.setUint32(18, dataDescriptor ? 0 : comp.length, true);
    lv.setUint32(22, dataDescriptor ? 0 : crudo.length, true);
    lv.setUint16(26, nombreBytes.length, true);
    local.set(nombreBytes, 30);

    partes.push(local, comp);
    let extraDesc = 0;
    if (dataDescriptor) {
      const dd = new Uint8Array(16);
      const dv = new DataView(dd.buffer);
      dv.setUint32(0, 0x08074b50, true);
      dv.setUint32(4, crc, true);
      dv.setUint32(8, comp.length, true);
      dv.setUint32(12, crudo.length, true);
      partes.push(dd);
      extraDesc = dd.length;
    }

    const central = new Uint8Array(46 + nombreBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, flags, true);
    cv.setUint16(10, 8, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, comp.length, true);
    cv.setUint32(24, crudo.length, true);
    cv.setUint16(28, nombreBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nombreBytes, 46);
    directorio.push(central);
    offset += local.length + comp.length + extraDesc;
  }

  let cdSize = 0;
  for (const d of directorio) cdSize += d.length;
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, directorio.length, true);
  ev.setUint16(10, directorio.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(new ArrayBuffer(offset + cdSize + eocd.length));
  let pos = 0;
  for (const p of partes) { out.set(p, pos); pos += p.length; }
  for (const d of directorio) { out.set(d, pos); pos += d.length; }
  out.set(eocd, pos);
  return out.buffer;
}

const categoriasBase: Categoria[] = [
  { id: 'c-comida', tipo: 'egreso', nombre: 'Comida', icono: 'utensils', color: '#F97316', orden: 0 },
  { id: 'c-otros-e', tipo: 'egreso', nombre: 'Otros', icono: 'otros', color: '#64748B', orden: 1 },
  { id: 'c-sueldo', tipo: 'ingreso', nombre: 'Sueldo', icono: 'briefcase', color: '#22C55E', orden: 0 },
  { id: 'c-otros-i', tipo: 'ingreso', nombre: 'Otros', icono: 'otros', color: '#64748B', orden: 1 },
];

describe('importarExcel: round-trip y .xlsx DEFLATE', () => {
  it('hace round-trip exacto con generarExcel y omite la fila Total', async () => {
    const movs: Movimiento[] = [
      { id: '1', tipo: 'ingreso', monto: 500000, categoriaId: 'c-sueldo', fecha: '2026-04-05', nota: 'Abril', creado: 1, editado: 1 },
      { id: '2', tipo: 'egreso', monto: 12050, categoriaId: 'c-comida', fecha: '2026-04-10', nota: 'Pan & café', creado: 2, editado: 2 },
    ];
    const xlsx = generarExcel(categoriasBase, movs);
    const archivo = await leerArchivoPlanilla('finanzas.xlsx', xlsx.buffer.slice(xlsx.byteOffset, xlsx.byteOffset + xlsx.byteLength));

    const idx = elegirHojaInicial(archivo.hojas);
    expect(idx).toBe(0);
    expect(archivo.hojas[idx].nombre).toBe('Movimientos');

    const mapeo = detectarMapeo(archivo.hojas[idx].filas);
    const res = construirImportacion(archivo.hojas[idx].filas, mapeo, categoriasBase);

    expect(res.nuevasCategorias).toHaveLength(0);
    expect(res.omitidas).toBe(1); // fila Total
    expect(res.movimientos).toHaveLength(2);
    expect(res.movimientos[0]).toMatchObject({ fecha: '2026-04-05', tipo: 'ingreso', monto: 500000, categoriaId: 'c-sueldo', nota: 'Abril' });
    expect(res.movimientos[1]).toMatchObject({ fecha: '2026-04-10', tipo: 'egreso', monto: 12050, categoriaId: 'c-comida', nota: 'Pan & café' });
  });

  it('lee .xlsx DEFLATE con sharedStrings (rich text + rPh), data descriptor, celdas dispersas y prefijos XML', async () => {
    const buf = await crearZipDeflate(
      {
        'xl/workbook.xml':
          '<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<x:sheets><x:sheet name="Resumen" sheetId="1" r:id="rId1"/><x:sheet name="Transacciones" sheetId="2" r:id="rId2"/></x:sheets>' +
          '</x:workbook>',
        'xl/_rels/workbook.xml.rels':
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Target="worksheets/sheet2.xml"/>' +
          '</Relationships>',
        'xl/sharedStrings.xml':
          '<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<x:si><x:t>Fecha</x:t></x:si>' +
          '<x:si><x:t>Concepto</x:t></x:si>' +
          '<x:si><x:t>Rubro</x:t></x:si>' +
          '<x:si><x:t>Importe</x:t></x:si>' +
          '<x:si><x:r><x:t>Café </x:t></x:r><x:r><x:t>con medialunas</x:t></x:r><x:rPh><x:t>IGNORAR</x:t></x:rPh></x:si>' +
          '<x:si><x:t>comida</x:t></x:si>' +
          '<x:si><x:t>Gimnasio</x:t></x:si>' +
          '</x:sst>',
        'xl/styles.xml':
          '<x:styleSheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          '<x:cellXfs count="2"><x:xf numFmtId="0"/><x:xf numFmtId="14"/></x:cellXfs>' +
          '</x:styleSheet>',
        'xl/worksheets/sheet1.xml':
          '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="inlineStr"><x:is><x:t>Resumen</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>',
        'xl/worksheets/sheet2.xml':
          '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData>' +
          '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c><x:c r="D1" t="s"><x:v>3</x:v></x:c></x:row>' +
          '<x:row r="2"><x:c r="A2" s="1"><x:v>46143</x:v></x:c><x:c r="B2" t="s"><x:v>4</x:v></x:c><x:c r="C2" t="s"><x:v>5</x:v></x:c><x:c r="D2"><x:v>-2500.5</x:v></x:c></x:row>' +
          // Celda dispersa: salta B y C
          '<x:row r="3"><x:c r="A3" s="1"><x:v>46144</x:v></x:c><x:c r="D3"><x:v>10000</x:v></x:c></x:row>' +
          '<x:row r="4"><x:c r="A4" s="1"><x:v>46145</x:v></x:c><x:c r="C4" t="s"><x:v>6</x:v></x:c><x:c r="D4"><x:v>-15000</x:v></x:c></x:row>' +
          '</x:sheetData></x:worksheet>',
      },
      true, // flag 0x0008 Data Descriptor
    );

    const archivo = await leerArchivoPlanilla('extracto.xlsx', buf);
    const idx = elegirHojaInicial(archivo.hojas);
    expect(idx).toBe(1);
    const mapeo = detectarMapeo(archivo.hojas[idx].filas);
    expect(mapeo.modoMonto).toBe('unico');
    expect(mapeo.colTipo).toBe(-1);
    expect(mapeo.tipoPorDefecto).toBe('ingreso');

    const res = construirImportacion(archivo.hojas[idx].filas, mapeo, categoriasBase);
    expect(res.omitidas).toBe(0);
    expect(res.movimientos).toHaveLength(3);
    expect(res.movimientos[0]).toMatchObject({ fecha: '2026-05-01', tipo: 'egreso', monto: 250050, categoriaId: 'c-comida', nota: 'Café con medialunas' });
    expect(res.movimientos[1]).toMatchObject({ fecha: '2026-05-02', tipo: 'ingreso', monto: 1000000, categoriaId: 'c-otros-i', nota: '' });
    expect(res.movimientos[2]).toMatchObject({ fecha: '2026-05-03', tipo: 'egreso', monto: 1500000, nota: '' });
    expect(res.nuevasCategorias).toHaveLength(1);
    expect(res.nuevasCategorias[0]).toMatchObject({ nombre: 'Gimnasio', tipo: 'egreso' });
    expect(res.movimientos[2].categoriaId).toBe(res.nuevasCategorias[0].id);
  });

  it('rechaza archivos .xls binarios antiguos con mensaje legible', async () => {
    const xls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await expect(leerArchivoPlanilla('viejo.xls', xls.buffer)).rejects.toThrow('Excel antiguo (.xls)');
  });
});

describe('importarExcel: columnas separadas y modos de signo', () => {
  it('detecta columnas separadas de Ingresos y Egresos', async () => {
    const csv = 'Fecha;Detalle;Ingresos;Egresos;Categoría\n01/05/2026;Sueldo;100000;;Sueldo\n02/05/2026;Super;;15500,25;Comida\n';
    const buf = encoder.encode(csv).buffer;
    const archivo = await leerArchivoPlanilla('banco.csv', buf);
    const mapeo = detectarMapeo(archivo.hojas[0].filas);
    expect(mapeo.modoMonto).toBe('separado');
    const res = construirImportacion(archivo.hojas[0].filas, mapeo, categoriasBase);
    expect(res.movimientos).toHaveLength(2);
    expect(res.movimientos[0]).toMatchObject({ tipo: 'ingreso', monto: 10000000, categoriaId: 'c-sueldo' });
    expect(res.movimientos[1]).toMatchObject({ tipo: 'egreso', monto: 1550025, categoriaId: 'c-comida' });
  });

  it('toma montos positivos sin columna Tipo como egreso por defecto', async () => {
    const csv = 'Fecha,Descripción,Monto\n2026-05-01,Alquiler,350000\n2026-05-02,Luz,12500.50\n';
    const archivo = await leerArchivoPlanilla('gastos.csv', encoder.encode(csv).buffer);
    const mapeo = detectarMapeo(archivo.hojas[0].filas);
    expect(mapeo.tipoPorDefecto).toBe('egreso');
    const res = construirImportacion(archivo.hojas[0].filas, mapeo, categoriasBase);
    expect(res.movimientos.every((m) => m.tipo === 'egreso')).toBe(true);
    expect(res.movimientos.map((m) => m.monto)).toEqual([35000000, 1250050]);
  });
});

describe('importarExcel: CSV (round-trip, US, Windows-1252)', () => {
  it('hace round-trip con generarCSV', async () => {
    const movs: Movimiento[] = [
      { id: 'm1', tipo: 'egreso', monto: 12550, categoriaId: 'c-comida', fecha: '2026-05-02', nota: 'Menú "especial"; hoy', creado: 1, editado: 1 },
    ];
    const csv = generarCSV(categoriasBase, movs);
    const archivo = await leerArchivoPlanilla('finanzas.csv', encoder.encode(csv).buffer);
    const mapeo = detectarMapeo(archivo.hojas[0].filas);
    const res = construirImportacion(archivo.hojas[0].filas, mapeo, categoriasBase);
    expect(res.movimientos[0]).toMatchObject({ fecha: '2026-05-02', tipo: 'egreso', monto: 12550, categoriaId: 'c-comida', nota: 'Menú "especial"; hoy' });
  });

  it('soporta CSV en formato US con comillas y paréntesis contables', async () => {
    const csv = 'Date,Amount,Description\n2026-05-01,"$1,250.50","Freelance, Mayo"\n2026-05-02,"(350.00)","Servicio"\n';
    const archivo = await leerArchivoPlanilla('us.csv', encoder.encode(csv).buffer);
    const mapeo = detectarMapeo(archivo.hojas[0].filas);
    const res = construirImportacion(archivo.hojas[0].filas, mapeo, categoriasBase);
    expect(res.movimientos).toHaveLength(2);
    expect(res.movimientos[0]).toMatchObject({ tipo: 'ingreso', monto: 125050, nota: 'Freelance, Mayo' });
    expect(res.movimientos[1]).toMatchObject({ tipo: 'egreso', monto: 35000, nota: 'Servicio' });
  });

  it('decodifica CSV en Windows-1252 con acentos y ñ', async () => {
    // "Fecha;Categoría;Monto;Nota\n01/05/2026;Educación;-500;Niño" en Windows-1252
    const bytes = new Uint8Array([
      ...encoder.encode('Fecha;Categor'),
      0xed, // í
      ...encoder.encode('a;Monto;Nota\n01/05/2026;Educaci'),
      0xf3, // ó
      ...encoder.encode('n;-500;Ni'),
      0xf1, // ñ
      ...encoder.encode('o'),
    ]);
    const archivo = await leerArchivoPlanilla('win.csv', bytes.buffer);
    const mapeo = detectarMapeo(archivo.hojas[0].filas);
    const res = construirImportacion(archivo.hojas[0].filas, mapeo, categoriasBase);
    expect(res.movimientos[0].nota).toBe('Niño');
    expect(res.nuevasCategorias[0].nombre).toBe('Educación');
  });
});

describe('parsearFechaCelda y parsearMontoCelda', () => {
  it('parsea múltiples formatos de fecha y rechaza fechas imposibles', () => {
    expect(parsearFechaCelda({ valor: '05/03/2026' })).toBe('2026-03-05');
    expect(parsearFechaCelda({ valor: '05/03/26' })).toBe('2026-03-05');
    expect(parsearFechaCelda({ valor: '2026-05-01 14:35:00' })).toBe('2026-05-01');
    expect(parsearFechaCelda({ valor: '15 abr 2026' })).toBe('2026-04-15');
    expect(parsearFechaCelda({ valor: '31/02/2026' })).toBeNull();
    expect(parsearFechaCelda({ valor: 46143, esFechaExcel: true })).toBe('2026-05-01');
    expect(parsearFechaCelda({ valor: 44681, esFechaExcel: true }, true)).toBe('2026-05-01');
  });

  it('parsea montos argentinos, contables, con signos Unicode y rechaza cero', () => {
    expect(parsearMontoCelda({ valor: '− $ 1.250,50' })).toEqual({ centavos: 125050, signo: -1, explicito: true });
    expect(parsearMontoCelda({ valor: '$ 15.000' })).toEqual({ centavos: 1500000, signo: 1, explicito: false });
    expect(parsearMontoCelda({ valor: '(400,25)' })).toEqual({ centavos: 40025, signo: -1, explicito: true });
    expect(parsearMontoCelda({ valor: '0' })).toBeNull();
    expect(parsearMontoCelda({ valor: 0 })).toBeNull();
  });
});
