import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../services/api_client.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../utils/pin_rules.dart';
import '../../widgets/pin_field.dart';

/// Xodim O'Z hisobining PIN-kodini almashtiradi.
///
/// Bu ILOVA QULFI EMAS. Bu — tizimga kiradigan PIN, u serverda
/// saqlanadi va kim ekanligingizni aniqlaydi.
///
/// Bitta formada: joriy PIN, yangi PIN, yangisini takrorlash. Joriy PIN
/// serverda tekshiriladi — busiz qo'lga tushgan ochiq telefon yetarli
/// bo'lardi. Joriy PIN eski (4–7 xonali) bo'lishi mumkin; yangisi
/// 2026-12-11 dan 8–12 raqam va oson bo'lmasligi kerak.
class ChangeAccountPinScreen extends StatefulWidget {
  const ChangeAccountPinScreen({super.key, this.client});

  /// Sinovda almashtirish uchun. Odatda `null`.
  final ApiClient? client;

  @override
  State<ChangeAccountPinScreen> createState() => _ChangeAccountPinScreenState();
}

class _ChangeAccountPinScreenState extends State<ChangeAccountPinScreen> {
  late final _api = widget.client ?? ApiClient.instance;
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _fresh = TextEditingController();
  final _repeat = TextEditingController();
  final _freshFocus = FocusNode();
  final _repeatFocus = FocusNode();

  String? _currentError;
  String? _error;
  var _saving = false;

  @override
  void dispose() {
    _current.dispose();
    _fresh.dispose();
    _repeat.dispose();
    _freshFocus.dispose();
    _repeatFocus.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() {
      _currentError = null;
      _error = null;
    });
    if (!_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() => _saving = true);

    try {
      await _api.post(
        '/api/v1/employees/me/pin',
        body: {'currentPin': _current.text, 'newPin': _fresh.text},
      );
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        if (e.code == 'wrong_pin') {
          _currentError = e.message;
          _current.clear();
        } else {
          _error = e.message;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = 'Ulanib bo\'lmadi. Internetni tekshiring.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('PIN-kodni o\'zgartirish')),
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
                      'Tizimga kiradigan PIN-kod. Yangisi $kPinMinLength–'
                      '$kPinMaxLength raqamdan iborat bo\'lsin; bir xil yoki '
                      'ketma-ket raqamlar (11111111, 12345678) qabul qilinmaydi.',
                      style: theme.textTheme.bodyMedium
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                    const SizedBox(height: 20),
                    PinField(
                      controller: _current,
                      label: 'Joriy PIN-kod',
                      autofocus: true,
                      enabled: !_saving,
                      errorText: _currentError,
                      textInputAction: TextInputAction.next,
                      onSubmitted: (_) => _freshFocus.requestFocus(),
                      validator: (v) =>
                          isPinInput(v ?? '') ? null : 'Joriy PIN-kodni kiriting',
                    ),
                    const SizedBox(height: 14),
                    PinField(
                      controller: _fresh,
                      focusNode: _freshFocus,
                      label: 'Yangi PIN-kod',
                      helper: '$kPinMinLength–$kPinMaxLength raqam',
                      enabled: !_saving,
                      textInputAction: TextInputAction.next,
                      onSubmitted: (_) => _repeatFocus.requestFocus(),
                      validator: (v) {
                        final problem = newPinProblem(v ?? '');
                        if (problem != null) return problem;
                        if (v == _current.text) {
                          return 'Yangi PIN joriysidan farq qilishi kerak';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 14),
                    PinField(
                      controller: _repeat,
                      focusNode: _repeatFocus,
                      label: 'Yangi PIN-kodni takrorlang',
                      enabled: !_saving,
                      onSubmitted: (_) => _save(),
                      validator: (v) =>
                          v == _fresh.text ? null : 'PIN-kodlar mos kelmadi',
                    ),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      Text(
                        _error!,
                        style: const TextStyle(
                          color: AppColors.danger,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    const SizedBox(height: 22),
                    FilledButton(
                      style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(50)),
                      onPressed: _saving ? null : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2.4, color: Colors.white),
                            )
                          : const Text('Saqlash'),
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
