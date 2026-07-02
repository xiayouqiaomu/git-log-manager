import React, { useState, useCallback } from 'react';
import { Button, Space, Typography, message } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';

const { Text, Paragraph } = Typography;

interface Gradient {
  css: string;
  angle: number;
  colors: string[];
}

function randomGradient(): Gradient {
  const hue1 = Math.floor(Math.random() * 360);
  const hue2 = (hue1 + 30 + Math.floor(Math.random() * 60)) % 360;
  const angle =
    [0, 45, 90, 135, 180, 225, 270, 315][Math.floor(Math.random() * 8)];
  const css = `linear-gradient(${angle}deg, hsl(${hue1}, 70%, 60%), hsl(${hue2}, 70%, 60%))`;
  return {
    css,
    angle,
    colors: [`hsl(${hue1}, 70%, 60%)`, `hsl(${hue2}, 70%, 60%)`],
  };
}

function generateBatch(count: number): Gradient[] {
  return Array.from({ length: count }, () => randomGradient());
}

const GradientGenerator: React.FC = () => {
  const [gradients, setGradients] = useState<Gradient[]>(() => generateBatch(9));

  const regenerate = useCallback(() => {
    setGradients(generateBatch(9));
  }, []);

  const copyGradient = useCallback(
    async (gradient: Gradient) => {
      try {
        await navigator.clipboard.writeText(gradient.css);
        message.success('已复制');
      } catch {
        message.error('复制失败');
      }
    },
    []
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text type="secondary">
          已生成 <Text strong style={{ color: 'var(--color-primary)' }}>{gradients.length}</Text> 个渐变
        </Text>
        <Button icon={<ReloadOutlined />} onClick={regenerate}>
          换一批
        </Button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
          gap: '12px',
        }}
      >
        {gradients.map((g, idx) => (
          <div
            key={idx}
            onClick={() => copyGradient(g)}
            style={{
              borderRadius: '8px',
              overflow: 'hidden',
              cursor: 'pointer',
              border: '2px solid transparent',
              transition: 'all 150ms ease',
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLDivElement).style.borderColor =
                'var(--color-primary)';
              (e.currentTarget as HTMLDivElement).style.transform = 'scale(1.02)';
              (e.currentTarget as HTMLDivElement).style.boxShadow =
                'var(--shadow-md)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLDivElement).style.borderColor = 'transparent';
              (e.currentTarget as HTMLDivElement).style.transform = 'scale(1)';
              (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
            }}
          >
            <div
              style={{
                height: '120px',
                background: g.css,
                display: 'flex',
                alignItems: 'flex-end',
              }}
            >
              <div
                style={{
                  width: '100%',
                  padding: '6px 10px',
                  background: 'rgba(0, 0, 0, 0.55)',
                }}
              >
                <Paragraph
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '10px',
                    color: 'rgba(255, 255, 255, 0.9)',
                    margin: 0,
                    lineHeight: 1.4,
                    wordBreak: 'break-all',
                  }}
                  ellipsis={{ rows: 2 }}
                >
                  {g.css}
                </Paragraph>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default GradientGenerator;
