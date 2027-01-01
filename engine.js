function detectDoubleTouchBounce(candles) {
  if (!candles || candles.length < 10) return null;
  const history = candles.slice(-24, -1);
  const last = candles[candles.length - 1];
  const avgRange = history.reduce((acc, c) => acc + Math.max(c.high - c.low, 0.000001), 0) / history.length;
  const tol = Math.max(avgRange * 0.28, 0.000001);

  const lows = history.map((c, i) => ({ i, low: c.low }));
  const minVal = Math.min(...lows.map(x => x.low));
  const lowTouches = lows.filter(x => Math.abs(x.low - minVal) <= tol);
  const clusteredLows = [];
  for (const t of lowTouches) {
    if (!clusteredLows.length || t.i - clusteredLows[clusteredLows.length - 1].i >= 2) {
      clusteredLows.push(t);
    }
  }
  const nearSupportNow = Math.abs(last.low - minVal) <= tol * 1.25 || last.low <= minVal + tol;
  if (clusteredLows.length >= 2 && nearSupportNow && last.close >= last.open) {
    return {
      decision: 'CALL',
      pattern: 'Doble Toque en Soporte (3er Rebote)',
      patternKey: 'double_support',
      quality: 'Alta',
      reason: `Acción del precio: el mercado ya tocó 2 veces el mínimo cercano a ${minVal.toFixed(5)} y en el 3er acercamiento muestra reacción/rebote alcista.`
    };
  }

  const highs = history.map((c, i) => ({ i, high: c.high }));
  const maxVal = Math.max(...highs.map(x => x.high));
  const highTouches = highs.filter(x => Math.abs(x.high - maxVal) <= tol);
  const clusteredHighs = [];
  for (const t of highTouches) {
    if (!clusteredHighs.length || t.i - clusteredHighs[clusteredHighs.length - 1].i >= 2) {
      clusteredHighs.push(t);
    }
  }
  const nearResistanceNow = Math.abs(last.high - maxVal) <= tol * 1.25 || last.high >= maxVal - tol;
  if (clusteredHighs.length >= 2 && nearResistanceNow && last.close <= last.open) {
    return {
      decision: 'PUT',
      pattern: 'Doble Toque en Resistencia (3er Rebote)',
      patternKey: 'double_resistance',
      quality: 'Alta',
      reason: `Acción del precio: el mercado ya tocó 2 veces el máximo cercano a ${maxVal.toFixed(5)} y en el 3er acercamiento muestra rechazo/rebote bajista.`
    };
  }

  return null;
}

export function analyzeCandlesticks(candles) {
  if (!candles || candles.length < 3) {
    return {
      decision: 'ESPERAR',
      pattern: 'Datos insuficientes',
      patternKey: 'neutral',
      lastCandle: '—',
      quality: 'Baja',
      reason: 'Se requieren al menos 3 velas cerradas para evaluar secuencias de velas japonesas.'
    };
  }

  const c1 = candles[candles.length - 1];
  const c2 = candles[candles.length - 2];
  const c3 = candles[candles.length - 3];

  const body = (c) => Math.abs(c.close - c.open);
  const range = (c) => Math.max(c.high - c.low, 0.000001);
  const upperWick = (c) => c.high - Math.max(c.open, c.close);
  const lowerWick = (c) => Math.min(c.open, c.close) - c.low;
  const isBull = (c) => c.close > c.open;
  const isBear = (c) => c.close < c.open;

  const b1 = body(c1);
  const r1 = range(c1);
  const uw1 = upperWick(c1);
  const lw1 = lowerWick(c1);
  const bRatio = b1 / r1;

  const lastLabel = isBull(c1) ? 'Alcista (Verde)' : isBear(c1) ? 'Bajista (Roja)' : 'Doji (Neutral)';

  const bounce = detectDoubleTouchBounce(candles);
  if (bounce) {
    return { ...bounce, lastCandle: lastLabel };
  }

  if (isBear(c2) && isBull(c1) && c1.close >= c2.open && c1.open <= c2.close && b1 > body(c2)) {
    return {
      decision: 'CALL',
      pattern: 'Envolvente Alcista',
      patternKey: 'engulfing_bull',
      lastCandle: lastLabel,
      quality: 'Alta',
      reason: 'La vela alcista cerró envolviendo por completo el cuerpo bajista anterior, indicando fuerte presión compradora y posible continuación al alza.'
    };
  }

  if (isBull(c2) && isBear(c1) && c1.open >= c2.close && c1.close <= c2.open && b1 > body(c2)) {
    return {
      decision: 'PUT',
      pattern: 'Envolvente Bajista',
      patternKey: 'engulfing_bear',
      lastCandle: lastLabel,
      quality: 'Alta',
      reason: 'La vela bajista envolvió el cuerpo alcista anterior, confirmando dominio vendedor y alta probabilidad de caída en la siguiente vela.'
    };
  }

  if (lw1 >= b1 * 2 && uw1 <= b1 * 0.6 && bRatio > 0.08) {
    return {
      decision: 'CALL',
      pattern: 'Martillo (Rechazo Inferior)',
      patternKey: 'hammer',
      lastCandle: lastLabel,
      quality: 'Media-Alta',
      reason: `Mecha inferior larga (${Math.round((lw1 / r1) * 100)}% del rango). Los vendedores intentaron bajar el precio pero los compradores rechazaron la caída.`
    };
  }

  if (uw1 >= b1 * 2 && lw1 <= b1 * 0.6 && bRatio > 0.08) {
    return {
      decision: 'PUT',
      pattern: 'Estrella Fugaz (Rechazo Superior)',
      patternKey: 'shooting_star',
      lastCandle: lastLabel,
      quality: 'Media-Alta',
      reason: `Mecha superior larga (${Math.round((uw1 / r1) * 100)}% del rango). Los compradores perdieron fuerza arriba y hubo fuerte rechazo vendedor.`
    };
  }

  if (isBear(c3) && body(c2) / range(c2) < 0.35 && isBull(c1) && c1.close > (c3.open + c3.close) / 2) {
    return {
      decision: 'CALL',
      pattern: 'Estrella de la Mañana',
      patternKey: 'morning_star',
      lastCandle: lastLabel,
      quality: 'Alta',
      reason: 'Secuencia de reversión de 3 velas: vela bajista, indecisión intermedia y vela alcista de confirmación superando el punto medio de la primera.'
    };
  }

  if (isBull(c3) && body(c2) / range(c2) < 0.35 && isBear(c1) && c1.close < (c3.open + c3.close) / 2) {
    return {
      decision: 'PUT',
      pattern: 'Estrella de la Tarde',
      patternKey: 'evening_star',
      lastCandle: lastLabel,
      quality: 'Alta',
      reason: 'Secuencia de reversión bajista de 3 velas: impulso alcista, vela pequeña de agotamiento y cierre bajista fuerte.'
    };
  }

  if (isBull(c3) && isBull(c2) && isBull(c1) && c1.close > c2.close && c2.close > c3.close) {
    return {
      decision: 'CALL',
      pattern: 'Tres Soldados Blancos',
      patternKey: 'three_soldiers',
      lastCandle: lastLabel,
      quality: 'Media-Alta',
      reason: 'Tres velas alcistas consecutivas con cierres crecientes confirman momentum comprador sólido.'
    };
  }

  if (isBear(c3) && isBear(c2) && isBear(c1) && c1.close < c2.close && c2.close < c3.close) {
    return {
      decision: 'PUT',
      pattern: 'Tres Cuervos Negros',
      patternKey: 'three_crows',
      lastCandle: lastLabel,
      quality: 'Media-Alta',
      reason: 'Tres velas bajistas consecutivas con cierres decrecientes confirman presión vendedora sostenida.'
    };
  }

  if (bRatio >= 0.8) {
    return {
      decision: isBull(c1) ? 'CALL' : 'PUT',
      pattern: isBull(c1) ? 'Marubozu Alcista' : 'Marubozu Bajista',
      patternKey: isBull(c1) ? 'marubozu_bull' : 'marubozu_bear',
      lastCandle: lastLabel,
      quality: 'Media-Alta',
      reason: `Vela de poder con ${Math.round(bRatio * 100)}% de cuerpo y mínimas mechas. Indica control absoluto de una sola fuerza.`
    };
  }

  if (bRatio <= 0.12) {
    return {
      decision: 'ESPERAR',
      pattern: 'Doji (Indecisión)',
      patternKey: 'doji',
      lastCandle: 'Doji (Neutral)',
      quality: 'Baja',
      reason: 'El precio de apertura y cierre son prácticamente iguales. Equilibrio total entre compradores y vendedores; no conviene operar.'
    };
  }

  if (bRatio >= 0.55) {
    return {
      decision: isBull(c1) ? 'CALL' : 'PUT',
      pattern: isBull(c1) ? 'Vela de Impulso Alcista' : 'Vela de Impulso Bajista',
      patternKey: isBull(c1) ? 'impulse_bull' : 'impulse_bear',
      lastCandle: lastLabel,
      quality: 'Media',
      reason: `Cuerpo sano del ${Math.round(bRatio * 100)}% respecto al rango total, sin rechazo opuesto fuerte.`
    };
  }

  return {
    decision: 'ESPERAR',
    pattern: 'Sin patrón claro',
    patternKey: 'neutral',
    lastCandle: lastLabel,
    quality: 'Baja',
    reason: 'La última vela no presenta un patrón de velas japonesas con ventaja clara.'
  };
}
