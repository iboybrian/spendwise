import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { FONT, RADIUS, useTheme } from '@/lib/theme';

interface FieldProps extends Omit<TextInputProps, 'style'> {
  left?: ReactNode;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** Text input in an outlined box. The border marks focus, so the browser's outline is dropped. */
export function Field({ left, right, style, onFocus, onBlur, ...input }: FieldProps) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={[styles.box, { backgroundColor: c.card, borderColor: focused ? c.accent : c.inputBorder }, style]}>
      {left}
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={input.placeholder}
        {...input}
        style={[styles.input, { color: c.text }]}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
      />
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 52,
    borderRadius: RADIUS.card, borderWidth: 1, paddingHorizontal: 16,
  },
  input: {
    flex: 1, minWidth: 0, height: '100%', fontFamily: FONT.regular, fontSize: 16,
    ...(Platform.OS === 'web' && ({ outlineStyle: 'none' } as any)),
  },
});
