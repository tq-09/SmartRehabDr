import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
    Modal,
    Platform,
    ScrollView,
    StyleSheet,
    Text, TextInput, TouchableOpacity,
    View
} from 'react-native';
import { COLORS, SHADOWS } from '../../constants/theme'; // تأكد من مسار الألوان
import { useLanguage } from '../../contexts/LanguageContext';

// مكتبة التمارين الوهمية للاختبار
const EXERCISE_LIBRARY = [
  { id: 'ex1', name: 'Knee Extension', category: 'Strengthening', icon: 'human-handsdown' },
  { id: 'ex2', name: 'Heel Slides', category: 'Flexibility', icon: 'human-handsup' },
  { id: 'ex3', name: 'Squats', category: 'Strengthening', icon: 'human-child' },
  { id: 'ex4', name: 'Arm Circles', category: 'Mobility', icon: 'human-greeting' },
];

export default function AddExerciseModal({ visible, onClose, onAdd, exerciseLibrary: exerciseLibraryProp = null }) {
  const { t } = useLanguage();
  const [selectedExercise, setSelectedExercise] = useState(null);
  const [dosageType, setDosageType] = useState('reps'); // 'reps' | 'time'
  const [sets, setSets] = useState('3');
  const [reps, setReps] = useState('10');
  const [minutes, setMinutes] = useState('5');
  const [targetAngle, setTargetAngle] = useState('');
  const [targetAngleError, setTargetAngleError] = useState('');

  const librarySource = exerciseLibraryProp?.length ? exerciseLibraryProp : EXERCISE_LIBRARY;

  const handleAdd = () => {
    if (!selectedExercise) return;
    const dosage = dosageType === 'reps' ? `${sets} Sets x ${reps} Reps` : `${minutes} Minutes`;
    const setsNum = dosageType === 'reps' ? parseInt(sets, 10) || 0 : 0;
    const repsNum = dosageType === 'reps' ? parseInt(reps, 10) || 0 : 0;
    const minutesNum = dosageType === 'time' ? parseInt(minutes, 10) || 0 : 0;
    const targetAngleNum = Number(targetAngle);
    if (!Number.isFinite(targetAngleNum) || targetAngleNum <= 0) {
      setTargetAngleError(t('targetAngleRequired'));
      return;
    }
    setTargetAngleError('');
    onAdd({
      ...selectedExercise,
      dosage,
      dosageType,
      sets: setsNum,
      reps: repsNum,
      minutes: minutesNum,
      targetAngle: targetAngleNum,
    });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.modalCard}>
          
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{t('addNewExercise')}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={28} color={COLORS.textLight} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
            
            {/* Search & Filter */}
            <View style={styles.searchFilterRow}>
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={20} color={COLORS.textLight} style={{ marginRight: 8 }}/>
                <TextInput 
                  style={styles.searchInput} 
                  placeholder={t('searchExercises')}
                  placeholderTextColor={COLORS.textLight}
                />
              </View>
              <TouchableOpacity style={styles.filterBtn}>
                <Text style={styles.filterText}>{t('allCategories')}</Text>
                <Ionicons name="chevron-down" size={16} color={COLORS.textDark} />
              </TouchableOpacity>
            </View>

            {/* Exercise Grid */}
            <Text style={styles.sectionLabel}>{t('selectExercise')}</Text>
            <View style={styles.gridContainer}>
              {librarySource.map((ex) => {
                const isSelected = selectedExercise?.id === ex.id;
                return (
                  <TouchableOpacity 
                    key={ex.id} 
                    style={[styles.exerciseItem, isSelected && styles.exerciseItemSelected]}
                    onPress={() => {
                      setSelectedExercise(ex);
                      setTargetAngle(ex.defaultTargetAngle != null ? String(ex.defaultTargetAngle) : '');
                      setTargetAngleError('');
                    }}
                  >
                    <View style={[styles.exIconBg, isSelected && { backgroundColor: COLORS.primary }]}>
                      <MaterialCommunityIcons name={ex.icon} size={32} color={isSelected ? COLORS.white : COLORS.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.exName, isSelected && { color: COLORS.primary }]}>{ex.name}</Text>
                      <Text style={styles.exCategory}>{ex.category}</Text>
                    </View>
                    {isSelected && <Ionicons name="checkmark-circle" size={24} color={COLORS.primary} />}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Dosage Settings */}
            <Text style={styles.sectionLabel}>{t('dosageConfiguration')}</Text>
            <View style={styles.dosageContainer}>
              
              {/* خيارات نوع الجرعة */}
              <View style={styles.dosageTabs}>
                <TouchableOpacity 
                  style={[styles.tabBtn, dosageType === 'reps' && styles.tabBtnActive]}
                  onPress={() => setDosageType('reps')}
                >
                  <Text style={[styles.tabText, dosageType === 'reps' && styles.tabTextActive]}>{t('bySetsReps')}</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={[styles.tabBtn, dosageType === 'time' && styles.tabBtnActive]}
                  onPress={() => setDosageType('time')}
                >
                  <Text style={[styles.tabText, dosageType === 'time' && styles.tabTextActive]}>{t('byTotalTime')}</Text>
                </TouchableOpacity>
              </View>

              {/* حقول الإدخال الديناميكية */}
              {dosageType === 'reps' ? (
                <View style={styles.inputsRow}>
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>{t('sets')}</Text>
                    <TextInput style={styles.numberInput} value={sets} onChangeText={setSets} keyboardType="numeric" />
                  </View>
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>{t('reps')}</Text>
                    <TextInput style={styles.numberInput} value={reps} onChangeText={setReps} keyboardType="numeric" />
                  </View>
                </View>
              ) : (
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>{t('totalMinutes')}</Text>
                  <TextInput style={styles.numberInput} value={minutes} onChangeText={setMinutes} keyboardType="numeric" />
                </View>
              )}

              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>{t('targetAngleDegrees')}</Text>
                <TextInput
                  style={styles.numberInput}
                  value={targetAngle}
                  onChangeText={(value) => {
                    setTargetAngle(value);
                    if (targetAngleError) setTargetAngleError('');
                  }}
                  keyboardType="numeric"
                  placeholder="120"
                  placeholderTextColor={COLORS.textLight}
                />
                {targetAngleError ? <Text style={styles.inputError}>{targetAngleError}</Text> : null}
              </View>
            </View>

          </ScrollView>

          {/* Submit Button */}
          <View style={styles.footer}>
            <TouchableOpacity 
              style={[styles.addBtn, !selectedExercise && { opacity: 0.5 }]} 
              disabled={!selectedExercise}
              onPress={handleAdd}
            >
              <Text style={styles.addBtnText}>{t('addToPlan')}</Text>
            </TouchableOpacity>
          </View>

        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 750, maxHeight: '90%', backgroundColor: COLORS.white, borderRadius: 16, padding: 24, ...SHADOWS.card },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  title: { fontSize: 22, fontWeight: 'bold', color: COLORS.primary },
  
  searchFilterRow: { flexDirection: Platform.OS === 'web' ? 'row' : 'column', gap: 16, marginBottom: 24 },
  searchContainer: { flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 8, paddingHorizontal: 12, height: 44 },
  searchInput: { flex: 1, height: '100%', outlineStyle: 'none', fontSize: 14 },
  filterBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 8, paddingHorizontal: 16, height: 44, minWidth: 160 },
  filterText: { fontSize: 14, color: COLORS.textDark, fontWeight: '500' },
  
  sectionLabel: { fontSize: 16, fontWeight: 'bold', color: COLORS.textDark, marginBottom: 12, marginTop: 10 },
  gridContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 20 },
  exerciseItem: { width: Platform.OS === 'web' ? 'calc(50% - 8px)' : '100%', flexDirection: 'row', alignItems: 'center', padding: 12, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 12, gap: 12, transition: 'all 0.2s' },
  exerciseItemSelected: { borderColor: COLORS.primary, backgroundColor: '#F0F4F8' },
  exIconBg: { width: 50, height: 50, backgroundColor: '#F5F7FA', borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  exName: { fontSize: 15, fontWeight: 'bold', color: COLORS.textDark },
  exCategory: { fontSize: 12, color: COLORS.textLight },
  
  dosageContainer: { backgroundColor: '#F8FAFC', padding: 16, borderRadius: 12, marginBottom: 10 },
  dosageTabs: { flexDirection: 'row', backgroundColor: '#E2E8F0', borderRadius: 8, padding: 4, marginBottom: 16 },
  tabBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  tabBtnActive: { backgroundColor: COLORS.white, ...SHADOWS.card },
  tabText: { fontSize: 14, fontWeight: '600', color: COLORS.textLight },
  tabTextActive: { color: COLORS.primary },
  inputsRow: { flexDirection: 'row', gap: 16 },
  inputGroup: { flex: 1 },
  inputLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textDark, marginBottom: 6 },
  numberInput: { height: 44, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.borderLight, borderRadius: 8, paddingHorizontal: 12, fontSize: 16, textAlign: 'center', outlineStyle: 'none' },
  inputError: { color: COLORS.danger, fontSize: 12, fontWeight: '600', marginTop: 6 },
  
  footer: { paddingTop: 20, borderTopWidth: 1, borderTopColor: COLORS.borderLight, marginTop: 10 },
  addBtn: { width: '100%', height: 48, backgroundColor: COLORS.primary, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  addBtnText: { color: COLORS.white, fontSize: 16, fontWeight: 'bold' }
});