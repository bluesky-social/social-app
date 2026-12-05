import {useFonts} from 'expo-font'

/*
 * IMPORTANT: This is unused. Expo statically extracts these fonts.
 *
 * All used fonts MUST be configured here. Unused fonts can be commented out.
 *
 * This is used for both web fonts and native fonts.
 */
export function DO_NOT_USE() {
  return useFonts({
    'Pretendard-Regular': require('../../../assets/fonts/pretendard/Pretendard-Regular.otf'),
    /*'Pretendard-Italic': require('../../../assets/fonts/pretendard/Pretendard-Italic.otf'),*/
    'Pretendard-Medium': require('../../../assets/fonts/pretendard/Pretendard-Medium.otf'),
    /*'Pretendard-MediumItalic': require('../../../assets/fonts/pretendard/Pretendard-MediumItalic.otf'),*/
    'Pretendard-SemiBold': require('../../../assets/fonts/pretendard/Pretendard-SemiBold.otf'),
    /*'Pretendard-SemiBoldItalic': require('../../../assets/fonts/pretendard/Pretendard-SemiBoldItalic.otf'),*/
    'Pretendard-Bold': require('../../../assets/fonts/pretendard/Pretendard-Bold.otf'),
    /*'Pretendard-BoldItalic': require('../../../assets/fonts/pretendard/Pretendard-BoldItalic.otf'),*/
  })
}
