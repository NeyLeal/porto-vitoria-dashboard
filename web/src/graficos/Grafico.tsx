import { useEffect, useRef } from 'react';
import { BarChart, CustomChart, LineChart } from 'echarts/charts';
import { AriaComponent, GridComponent, TooltipComponent } from 'echarts/components';
import { init, use as registrar, type ECharts, type EChartsCoreOption } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

registrar([BarChart, LineChart, CustomChart, AriaComponent, GridComponent, TooltipComponent, CanvasRenderer]);

interface Props {
  opcao: EChartsCoreOption;
  descricao: string;
  altura?: number;
}

function prefereMenosMovimento(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function Grafico({ opcao, descricao, altura = 320 }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  const grafico = useRef<ECharts | null>(null);

  useEffect(() => {
    const elemento = raiz.current;
    if (elemento === null) {
      return undefined;
    }
    const instancia = init(elemento, undefined, { renderer: 'canvas' });
    grafico.current = instancia;
    let observador: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observador = new ResizeObserver(() => {
        instancia.resize();
      });
      observador.observe(elemento);
    }
    return () => {
      observador?.disconnect();
      instancia.dispose();
      grafico.current = null;
    };
  }, []);

  useEffect(() => {
    grafico.current?.setOption({ animation: !prefereMenosMovimento(), ...opcao }, true);
  }, [opcao]);

  return <div ref={raiz} className="grafico" role="img" aria-label={descricao} style={{ height: altura }} />;
}
