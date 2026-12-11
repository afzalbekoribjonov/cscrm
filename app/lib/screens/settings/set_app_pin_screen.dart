import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../services/app_lock_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../widgets/pin_field.dart';

/// Ilova qulfi uchun PIN o'rnatish: kiriting va takrorlang.
///
/// Takrorlash SHART: bu PIN'ni tiklab bo'lmaydi (u serverda emas,
/// qurilmada). Bir marta xato terilsa, foydalanuvchi o'z ilovasidan
/// chiqib qolardi.
class SetAppPinScreen extends StatefulWidget {
  const SetAppPinScreen({super.key, this.service});

  /// Sinovda almashtirish uchun. Odatda `null`.
  final AppLockService? service;

  @override
  State<SetAppPinScreen> createState() => _SetAppPinScreenState();
}

class _SetAppPinScreenState extends State<SetAppPinScreen> {
  late final _lock = widget.service ?? AppLockService.instance;
  final _formKey = GlobalKey<FormState>();
  final _pin = TextEditingController();
  final _repeat = TextEditingController();
  final _repeatFocus = FocusNode();
  var _saving = false;

  @override
  void dispose() {
    _pin.dispose();
    _repeat.dispose();
    _repeatFocus.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _saving = true);
    await _lock.setPin(_pin.text);
    if (mounted) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const min = AppLockService.minLength;
    const max = AppLockService.maxLength;

    return Scaffold(
      appBar: AppBar(title: const Text('Ilova qulfi PIN-kodi')),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(Gap.page, 16, Gap.page, 24),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Ilova ochilganda so\'raladi. Faqat shu telefonda '
                      'saqlanadi — unutsangiz, ilovadan chiqib qayta kirasiz.',
                      style: theme.textTheme.bodyMedium
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                    const SizedBox(height: 20),
                    PinField(
                      controller: _pin,
                      label: 'Yangi PIN-kod',
                      helper: '$min–$max raqam',
                      maxLength: max,
                      autofocus: true,
                      textInputAction: TextInputAction.next,
                      onSubmitted: (_) => _repeatFocus.requestFocus(),
                      validator: (v) {
                        final value = v ?? '';
                        if (value.length < min || value.length > max) {
                          return '$min–$max ta raqam kiriting';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 14),
                    PinField(
                      controller: _repeat,
                      focusNode: _repeatFocus,
                      label: 'PIN-kodni takrorlang',
                      maxLength: max,
                      onSubmitted: (_) => _save(),
                      validator: (v) =>
                          v == _pin.text ? null : 'PIN-kodlar mos kelmadi',
                    ),
                    const SizedBox(height: 22),
                    FilledButton(
                      style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(50)),
                      onPressed: _saving ? null : _save,
                      child: const Text('Saqlash'),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'PIN-kodni hech kimga aytmang.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: AppColors.warning),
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
