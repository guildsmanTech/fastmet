import {Modal, ModalProps, Platform, StyleSheet, View} from "react-native";

/**
 * A transparent `Modal` on Android, a full-screen view on iOS. iOS shows one
 * `Modal` at a time: a modal opened while another is up, or still closing,
 * never appears. As a view, real modals can still open over it.
 *
 * Render it directly inside a full-screen container (screen root, a real
 * `Modal`, or the root layout); its zIndex keeps it above its siblings. On
 * iOS it appears without the fade.
 */
export default function OverlayModal({
  visible = true,
  children,
  ...props
}: ModalProps) {
  if (Platform.OS !== "ios") {
    return (
      <Modal visible={visible} {...props}>
        {children}
      </Modal>
    );
  }

  if (!visible) return null;

  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {...StyleSheet.absoluteFillObject, zIndex: 1000},
});
