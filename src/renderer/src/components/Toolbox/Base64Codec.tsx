import React, { useState, useCallback } from 'react';
import { Input, Segmented, Button, Space, Typography, message } from 'antd';
import { CopyOutlined, SwapOutlined } from '@ant-design/icons';

const { TextArea } = Input;
const { Text } = Typography;

const Base64Codec: React.FC = () => {
  const [mode, setMode] = useState<string>('encode');
  const [input, setInput] = useState('');
  const [output, setOutput] = useState('');
  const [decodeError, setDecodeError] = useState<string | null>(null);

  const handleConvert = useCallback(() => {
    if (!input.trim()) {
      setOutput('');
      setDecodeError(null);
      return;
    }

    if (mode === 'encode') {
      try {
        const result = btoa(
          encodeURIComponent(input).replace(/%([0-9A-F]{2})/g, (_match, p1) =>
            String.fromCharCode(parseInt(p1, 16))
          )
        );
        setOutput(result);
        setDecodeError(null);
      } catch (e) {
        setOutput('');
        setDecodeError('编码失败');
      }
    } else {
      try {
        const decoded = decodeURIComponent(
          atob(input)
            .split('')
            .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
            .join('')
        );
        setOutput(decoded);
        setDecodeError(null);
      } catch {
        setOutput('');
        setDecodeError('无效的 Base64 字符串');
      }
    }
  }, [input, mode]);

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
        <Segmented
          options={[
            { label: '编码', value: 'encode' },
            { label: '解码', value: 'decode' },
          ]}
          value={mode}
          onChange={(val) => {
            setMode(val as string);
            setOutput('');
            setDecodeError(null);
          }}
        />
        <Button type="primary" icon={<SwapOutlined />} onClick={handleConvert}>
          转换
        </Button>
        <Button icon={<CopyOutlined />} onClick={copyOutput} disabled={!output}>
          复制
        </Button>
      </Space>

      <div style={{ display: 'flex', gap: '16px', flex: 1, minHeight: 0 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Text type="secondary" style={{ marginBottom: '8px', fontSize: '12px' }}>
            {mode === 'encode' ? '输入文本' : '输入 Base64'}
          </Text>
          <TextArea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={mode === 'encode' ? '输入要编码的文本...' : '输入 Base64 字符串...'}
            style={{
              flex: 1,
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              resize: 'none',
            }}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <Text type="secondary" style={{ marginBottom: '8px', fontSize: '12px' }}>
            {mode === 'encode' ? 'Base64 结果' : '解码结果'}
          </Text>
          <TextArea
            value={output}
            readOnly
            placeholder={mode === 'encode' ? 'Base64 编码结果...' : '解码结果...'}
            style={{
              flex: 1,
              fontFamily: 'var(--font-mono)',
              fontSize: '13px',
              resize: 'none',
              background: 'var(--color-bg-secondary)',
            }}
          />
          {decodeError && (
            <Text type="danger" style={{ marginTop: '8px', fontSize: '12px' }}>
              {decodeError}
            </Text>
          )}
        </div>
      </div>
    </div>
  );
};

export default Base64Codec;
