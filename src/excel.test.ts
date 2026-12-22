import { describe, expect, it } from 'vitest';
import { fechaASerialExcel, generarExcel } from './excel';
import type { Categoria, Movimiento } from './types';

const decoder = new TextDecoder();

function leerEntradasZip(zip: Uint8Array): Map<string, string> {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const entradas = new Map<string, string>();
  let pos = 0;

  while (pos + 4 <= zip.length && view.getUint32(pos, true) === 0x04034b50) {
    const compSize = view.getUint32(pos + 18, true);
    const nameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nombre = decoder.decode(zip.subarray(pos + 30, pos + 30 + nameLen));
    const inicioDatos = pos + 30 + nameLen + extraLen;
    const contenido = decoder.decode(zip.subarray(inicioDatos, inicioDatos + compSize));
    entradas.set(nombre, contenido);
    pos = inicioDatos + compSize;
  }
  return entradas;
}

const categorias: Categoria[] = [
  { id: 'c-comida', tipo: 'egreso', nombre: 'Comida', icono: 'utensils', color: '#F97316', orden: 0 },
  { id: 'c-ocio', tipo: 'egreso', nombre: 'Ocio & Salidas', icono: 'gamepad', color: '#EC4899', orden: 1 },
  { id: 'c-sueldo', tipo: 'ingreso', nombre: 'Sueldo', icono: 'briefcase', color: '#22C55E', orden: 2 },
];

const movimientos: Movimiento[] = [
  { id: 'm1', tipo: 'ingreso', monto: 500000, categoriaId: 'c-sueldo', fecha: '2026-04-05', nota: 'Abril', creado: 1, editado: 1 },
  { id: 'm2', tipo: 'egreso', monto: 12050, categoriaId: 'c-comida', fecha: '2026-04-10', nota: 'Pan <caliente> & "café"\u0007 \'ok\'', creado: 2, editado: 2 },
  { id: 'm3', tipo: 'egreso', monto: 8000, categoriaId: 'c-ocio', fecha: '2026-05-01', nota: 'Cine', creado: 3, editado: 3 },
  { id: 'm4', tipo: 'egreso', monto: 2000, categoriaId: 'borrada', fecha: '2026-05-01', nota: 'Varios', creado: 4, editado: 4 },
  { id: 'm5', tipo: 'ingreso', monto: 100000, categoriaId: 'c-sueldo', fecha: '2026-05-03', nota: 'Bono', creado: 5, editado: 5 },
];

describe('fechaASerialExcel', () => {
  it('convierte fechas ISO a serial numérico de Excel independientemente de zona horaria', () => {
    expect(fechaASerialExcel('1900-03-01')).toBe(61);
    expect(fechaASerialExcel('2000-01-01')).toBe(36526);
    expect(fechaASerialExcel('2026-05-01')).toBe(46143);
  });
});

describe('generarExcel', () => {
  it('genera un archivo .xlsx válido con 3 hojas, estilos, escape XML y fórmulas cacheadas', () => {
    const zip = generarExcel(categorias, movimientos, new Date(2026, 4, 10, 14, 30, 0));

    // Firmas ZIP: Local File Header al inicio y End of Central Directory al final
    expect(zip[0]).toBe(0x50);
    expect(zip[1]).toBe(0x4b);
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
    expect(zip[zip.length - 22]).toBe(0x50);
    expect(zip[zip.length - 21]).toBe(0x4b);
    expect(zip[zip.length - 20]).toBe(0x05);
    expect(zip[zip.length - 19]).toBe(0x06);

    const entradas = leerEntradasZip(zip);
    expect([...entradas.keys()].sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
      'xl/worksheets/sheet3.xml',
    ]);

    const workbook = entradas.get('xl/workbook.xml')!;
    expect(workbook).toContain('name="Movimientos"');
    expect(workbook).toContain('name="Resumen mensual"');
    expect(workbook).toContain('name="Por categoría"');

    // Styles: fills obligatorios 0=none y 1=gray125
    const styles = entradas.get('xl/styles.xml')!;
    expect(styles).toContain('<fill><patternFill patternType="none"/></fill>');
    expect(styles).toContain('<fill><patternFill patternType="gray125"/></fill>');

    // Hoja 1: Movimientos
    const s1 = entradas.get('xl/worksheets/sheet1.xml')!;
    expect(s1).toContain('<v>46143</v>'); // 2026-05-01
    expect(s1).toContain('<v>-120.5</v>');
    expect(s1).toContain('<v>5000</v>');
    expect(s1).toContain('Pan &lt;caliente&gt; &amp; &quot;café&quot; &apos;ok&apos;');
    expect(s1).not.toContain('\u0007');
    expect(s1).toContain('Sin categoría');
    expect(s1).toContain('<f>SUM(D2:D6)</f><v>5779.5</v>');
    expect(s1.indexOf('<autoFilter ref="A1:E6"/>')).toBeGreaterThan(s1.indexOf('</sheetData>'));

    // Hoja 2: Resumen mensual
    const s2 = entradas.get('xl/worksheets/sheet2.xml')!;
    expect(s2).toContain('Abril 2026');
    expect(s2).toContain('Mayo 2026');
    expect(s2).toContain('<f>B2-C2</f><v>4879.5</v>');
    expect(s2).toContain('<f>B3-C3</f><v>900</v>');
    expect(s2).toContain('<f>SUM(B2:B3)</f><v>6000</v>');
    expect(s2).toContain('<f>SUM(C2:C3)</f><v>220.5</v>');
    expect(s2).toContain('<f>B4-C4</f><v>5779.5</v>');
    expect(s2).toContain('<f>SUM(E2:E3)</f><v>5</v>');

    // Hoja 3: Por categoría
    const s3 = entradas.get('xl/worksheets/sheet3.xml')!;
    expect(s3).toContain('Ocio &amp; Salidas');
    expect(s3).toContain('Sin categoría');
    expect(s3).toContain('<f>D2/$D$5</f>');
    expect(s3).toContain('Total Egresos');
    expect(s3).toContain('<f>SUM(D2:D4)</f><v>220.5</v>');
    expect(s3).toContain('Total Ingresos');
    expect(s3).toContain('<f>D6/$D$7</f><v>1</v>');
    expect(s3).toContain('<f>SUM(D6:D6)</f><v>6000</v>');
  });

  it('genera un .xlsx válido cuando no hay movimientos', () => {
    const zip = generarExcel(categorias, []);
    const entradas = leerEntradasZip(zip);
    expect(entradas.size).toBe(8);
    expect(entradas.get('xl/worksheets/sheet1.xml')).toContain('<autoFilter ref="A1:E1"/>');
    expect(entradas.get('xl/worksheets/sheet1.xml')).not.toContain('Total');
    expect(entradas.get('xl/worksheets/sheet2.xml')).not.toContain('SUM(');
    expect(entradas.get('xl/worksheets/sheet3.xml')).not.toContain('Total Egresos');
  });
});
