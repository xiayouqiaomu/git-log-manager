import React, { useState, useCallback } from 'react';
import { Input, Button, Space, message, Typography } from 'antd';
import { FormatPainterOutlined, CompressOutlined, CopyOutlined } from '@ant-design/icons';

const { TextArea } = Input;
const { Text } = Typography;

const JsonFormatter: React.FC = () => {
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [error, setError] = useState<string | null>(null);

  const format = useCallback(() => {
    try {
      const parsed = JSON.parse(input);
      setOutput(JSON.stringify(parsed, null, 2));
      setError(null);
    } catch (e: unknown) {
      const err = e as SyntaxError;
      const match = err.message.match(/position\s+(\d+)/);
      if (match) {
        const pos = parseInt(match[1], 10);
        const beforeErr = input.substring(0, pos);
        const line = (beforeErr.match(/\n/g) || []).length + 1;
        const lineStart = beforeErr.lastIndexOf('\n') + 1;
        const col = pos - lineStart + 1;
        setError(`第 ${line} 行, 第 ${col} 列: ${err.message}`);
      } else {
        setError(err.message);
      }
      setOutput('');
    }
  }, [input]);

  const compress = useCallback(() => {
    try {
      const parsed = JSON.parse(input);
      setOutput(JSON.stringify(parsed));
      setError(null);
    } catch (e: unknown) {
      const err = e as SyntaxError;
      setError(`JSON 解析失败: ${err.message}`);
      setOutput('');
    }
  }, [input]);

  const copyOutput = useCallback(async () => {
    if (!output) {
      message.warning('没有可复制的内容');
      return;
    }
    try {
      await navigator.clipboard.writeText(output);
      message.success('已复制');
    } catch {
      message.error('复制失败');
    }
  }, [output]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      <Space>
        <Button type="primary" icon={<FormatPainterOutlined />} onClick={format}>
          格式化
        </Button>
        <Button icon={<CompressOutlined />} onClick={compress}>
          压缩
        </Button>
        <Button icon={<CopyOutlined />} onClick={copyOutput} disabled={!output}>
          复制
        </Button>
      </Space>

      <div style={{ display: 'flex', gap: '16px', flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Text type="secondary" style={{ marginBottom: '8px', fontSize: '12px' }}>
            输入 JSON
          </Text>
          <TextArea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder='{"key": "value"}'
            style={{
              flex: 1,
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              resize: 'none',
            }}
          />
          {error && (
            <Text type="danger" style={{ marginTop: '8px', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
              {error}
            </Text>
          )}
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Text type="secondary" style={{ marginBottom: '8px', fontSize: '12px' }}>
            输出
          </Text>
          <TextArea
            value={output}
            readOnly
            placeholder="格式化/压缩结果将显示在此处"
            style={{
              flex: 1,
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              resize: 'none',
              background: 'var(--color-bg-secondary)',
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default JsonFormatter;
