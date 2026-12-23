import { buildQrSvgData } from 'Air/components/qrSvg';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export interface AirQrCodeProps {
  value: string;
  size?: number;
}

export function AirQrCode({ value, size = 196 }: AirQrCodeProps) {
  const { path, moduleCount } = useMemo(() => buildQrSvgData(value), [value]);

  return (
    <View style={ [styles.card, { width: size, height: size }] }>
      <Svg
        width={ size }
        height={ size }
        viewBox={ `0 0 ${moduleCount} ${moduleCount}` }
      >
        <Path d={ path } fill="#000000" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
