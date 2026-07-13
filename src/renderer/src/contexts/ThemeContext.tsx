import React, { createContext, useContext } from 'react';

interface ThemeContextValue {
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({ isDark: false });

export const useTheme = () => useContext(ThemeContext);

export const ThemeProvider: React.FC<{ isDark: boolean; children: React.ReactNode }> = ({ isDark, children }) => (
  <ThemeContext.Provider value={{ isDark }}>
    {children}
  </ThemeContext.Provider>
);