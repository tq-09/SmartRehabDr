export const COLORS = {
  primary: '#1E3A5F',      // أزرق غامق
  background: '#F5F7FA',   // خلفية رمادي فاتح
  white: '#FFFFFF',
  textDark: '#2C3E50',
  textLight: '#8A98A8',
  borderLight: '#E0E6ED',
  success: '#2ECC71',      // Active
  warning: '#F1C40F',      // Ongoing
  danger: '#E74C3C',       // Cancelled
};

export const Colors = {
  light: {
    text: COLORS.textDark,
    background: COLORS.background,
    tint: COLORS.primary,
    icon: COLORS.textLight,
    tabIconDefault: COLORS.textLight,
    tabIconSelected: COLORS.primary,
  },
  dark: {
    text: COLORS.white,
    background: '#11181C',
    tint: COLORS.white,
    icon: '#9BA1A6',
    tabIconDefault: '#9BA1A6',
    tabIconSelected: COLORS.white,
  },
};

export const SHADOWS = {
  card: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 25,
    elevation: 5, // للاندرويد
  }
};