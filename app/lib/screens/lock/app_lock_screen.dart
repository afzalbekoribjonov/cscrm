import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../branding/logo.dart';
import '../../services/app_lock_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../widgets/pin_field.dart';

/// Ilova qulfi ekrani — PIN yoki barmoq izi so'raydi.
///
/// Bu ekrandan CHIQIB bo'lmaydi: orqaga tugmasi ham, ekranni surish
/// ham ishlamaydi. Yagona yo'l — to'g'ri PIN. Aks holda qulfning
/// ma'nosi qolmasdi.
///
/// PIN telefonning o'z raqamli klaviaturasi bilan kiritiladi ([PinField]).
class AppLockScreen extends StatefulWidget {
  const AppLockScreen({super.key, required this.onUnlocked, this.service});

  final VoidCallback onUnlocked;

  /// Sinovda almashtirish uchun. Odatda `null`.
  final AppLockService? service;

  @override
  State<AppLockScreen> createState() => _AppLockScreenState();
}

class _AppLockScreenState extends State<AppLockScreen> {
  late final _lock = widget.service ?? AppLockService.instance;
  final _pin = TextEditingController();
  final _focus = FocusNode();

  var _wrong = false;
  var _checking = false;
  var _biometricsReady = false;

  @override
  void initState() {
    super.initState();
    _tryBiometrics();
  }

  @override
  void dispose() {
    _pin.dispose();
    _focus.dispose();
    super.dispose();
  }

  /// Barmoq izi yoqilgan bo'lsa — darhol so'raymiz.
  ///
  /// Foydalanuvchi uni bekor qilsa PIN kiritish qoladi, shuning uchun
  /// bu yerda hech qanday xatolik ko'rsatilmaydi — faqat klaviatura
  /// ochiladi.
  Future<void> _tryBiometrics() async {
    if (!await _lock.biometricsEnabled()) {
      if (mounted) _focus.requestFocus();
      return;
    }
    if (!mounted) return;
    setState(() => _biometricsReady = true);

    if (await _lock.authenticateBiometric() == BiometricResult.ok) {
      widget.onUnlocked();
      return;
    }
    if (mounted) _focus.requestFocus();
  }

  Future<void> _check() async {
    final pin = _pin.text;
    if (_checking) return;
    if (pin.length < AppLockService.minLength) {
      setState(() => _wrong = true);
      _focus.requestFocus();
      return;
    }
    setState(() => _checking = true);
    final ok = await _lock.verify(pin);
    if (ok) {
      widget.onUnlocked();
      return;
    }
    if (!mounted) return;
    _pin.clear();
    setState(() {
      _checking = false;
      _wrong = true;
    });
    _focus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return PopScope(
      // Orqaga tugmasi qulfni ochib yubormasligi kerak.
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(Gap.page, 24, Gap.page, 24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 400),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Center(child: CscrmMark(size: 64)),
                    const SizedBox(height: 20),
                    Text(
                      'Ilova qulflangan',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.titleLarge
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Davom etish uchun PIN-kodni kiriting',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                    const SizedBox(height: 22),
                    PinField(
                      controller: _pin,
                      focusNode: _focus,
                      maxLength: AppLockService.maxLength,
                      enabled: !_checking,
                      errorText: _wrong ? 'PIN xato' : null,
                      onChanged: (_) {
                        if (_wrong) setState(() => _wrong = false);
                      },
                      onSubmitted: (_) => _check(),
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(50)),
                      onPressed: _checking ? null : _check,
                      child: _checking
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2.4, color: Colors.white),
                            )
                          : const Text('Ochish'),
                    ),
                    if (_biometricsReady) ...[
                      const SizedBox(height: 8),
                      TextButton.icon(
                        onPressed: _tryBiometrics,
                        icon: const Icon(Icons.fingerprint_rounded),
                        label: const Text('Barmoq izi'),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Text(
                      'PIN-kodni unutdingizmi? Ilovani o\'chirib-qayta o\'rnating '
                      'va hisobingizga qayta kiring.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: context.colorTextTertiary),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
