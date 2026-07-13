import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, SHADOWS } from '../constants/theme';

/**
 * @param {{
 *   options: Array<{ key: string, label: string, rangeLabel?: string }>,
 *   selectedKey: string,
 *   onSelect: (key: string) => void,
 *   title?: string,
 * }} props
 */
export function WeekSelector({ options, selectedKey, onSelect, title }) {
  const [open, setOpen] = useState(false);
  const selected = useMemo(
    () => options.find((option) => option.key === selectedKey) ?? options[0],
    [options, selectedKey]
  );

  if (!options.length) return null;

  return (
    <View style={styles.wrap}>
      {title ? <Text style={styles.title}>{title}</Text> : null}
      <TouchableOpacity style={styles.trigger} onPress={() => setOpen(true)} accessibilityRole="button">
        <View style={styles.triggerTextWrap}>
          <Text style={styles.triggerLabel}>{selected?.label ?? '—'}</Text>
          {selected?.rangeLabel ? <Text style={styles.triggerRange}>{selected.rangeLabel}</Text> : null}
        </View>
        <Ionicons name="chevron-down" size={18} color={COLORS.textDark} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.menu} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.menuTitle}>{title}</Text>
            <ScrollView style={styles.menuScroll} keyboardShouldPersistTaps="handled">
              {options.map((option) => {
                const active = option.key === selectedKey;
                return (
                  <TouchableOpacity
                    key={option.key}
                    style={[styles.option, active && styles.optionActive]}
                    onPress={() => {
                      onSelect(option.key);
                      setOpen(false);
                    }}
                  >
                    <View style={styles.optionTextWrap}>
                      <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{option.label}</Text>
                      {option.rangeLabel ? (
                        <Text style={[styles.optionRange, active && styles.optionRangeActive]}>{option.rangeLabel}</Text>
                      ) : null}
                    </View>
                    {active ? <Ionicons name="checkmark" size={18} color={COLORS.primary} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 20, zIndex: Platform.OS === 'web' ? 10 : 0 },
  title: { fontSize: 13, fontWeight: '700', color: COLORS.textLight, marginBottom: 8, textTransform: 'uppercase' },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 52,
    ...SHADOWS.card,
  },
  triggerTextWrap: { flex: 1, paddingRight: 12 },
  triggerLabel: { fontSize: 15, fontWeight: '700', color: COLORS.textDark },
  triggerRange: { fontSize: 12, color: COLORS.textLight, marginTop: 2 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  menu: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '70%',
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    ...SHADOWS.card,
  },
  menuTitle: { fontSize: 16, fontWeight: '700', color: COLORS.textDark, marginBottom: 12 },
  menuScroll: { maxHeight: 360 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  optionActive: { backgroundColor: '#F0F4F8' },
  optionTextWrap: { flex: 1, paddingRight: 8 },
  optionLabel: { fontSize: 15, fontWeight: '600', color: COLORS.textDark },
  optionLabelActive: { color: COLORS.primary },
  optionRange: { fontSize: 12, color: COLORS.textLight, marginTop: 2 },
  optionRangeActive: { color: COLORS.primary },
});
