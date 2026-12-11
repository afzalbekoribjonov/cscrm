import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../l10n/text.dart';
import '../../branding/app_branding.dart';
import '../../branding/logo.dart';
import '../../platform/app_platform.dart';
import '../../services/app_version.dart';
import '../../services/auth_service.dart';
import '../../services/session_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../utils/open_link.dart';
import '../../utils/pin_rules.dart';
import '../../widgets/license_gate.dart';
import '../../widgets/pin_field.dart';
import '../home/home_shell.dart';
import 'register_business_screen.dart';

/// Kirish oynasi — xodim (telefon + PIN) yoki boshqaruvchi (login + parol).
///
/// Tekshiruv SERVERDA: xodimning PIN'i backend'da (bcrypt, 5 xato — 15
/// daqiqa blok), egasining paroli Firebase Auth'da. Kirgandan keyin obuna
/// holati ham serverdan olinadi (`LicenseGate`), shundan so'ng ilova
/// Firebase bilan to'g'ridan-to'g'ri ishlaydi. Veb-versiyada ham xuddi shu.
///
/// 2026-12-11: ilovaning o'z raqam tugmalari o'rniga telefonning raqamli
/// klaviaturasi ([PinField]); oxirgi tanlangan rol va xodimning telefon
/// raqami eslab qolinadi; server uyg'onayotgan bo'lsa (Render bepul tarifi)
/// bu haqda yoziladi; parollar menejeri (iCloud Keychain, Google) login
/// ma'lumotlarini saqlab, keyin o'zi to'ldira oladi.
class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    this.service,
    @visibleForTesting this.forceInstallHint = false,
  });

  /// Sinovda almashtirish uchun. Odatda `null` ([AuthService]).
  final SignInBackend? service;

  /// Rasm va sinov uchun: "Bosh ekranga qo'shish" maslahati (aslida faqat
  /// iPhone Safari'da chiqadi).
  final bool forceInstallHint;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

const _kLastRole = 'login_last_role';
const _kLastPhone = 'login_last_phone';
const _kInstallHintClosed = 'login_install_hint_closed';

class _LoginScreenState extends State<LoginScreen> {
  late final SignInBackend _service = widget.service ?? AuthService();

  /// 0 — xodim, 1 — boshqaruvchi.
  var _role = 0;
  String _lastPhone = '';
  var _restored = false;
  var _installHint = false;

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    final prefs = await SharedPreferences.getInstance();
    if (!mounted) return;
    setState(() {
      _role = prefs.getInt(_kLastRole) == 1 ? 1 : 0;
      _lastPhone = prefs.getString(_kLastPhone) ?? '';
      _restored = true;
      // iPhone'da veb-versiya bosh ekranga qo'shilsa — ilovadek ochiladi
      // (manzil qatorisiz, o'z belgisi bilan).
      _installHint = widget.forceInstallHint ||
          (AppPlatform.isIosWeb &&
              !AppPlatform.isStandaloneWeb &&
              prefs.getBool(_kInstallHintClosed) != true);
    });
  }

  Future<void> _closeInstallHint() async {
    setState(() => _installHint = false);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kInstallHintClosed, true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    final headerHeight = (media.size.height * 0.36).clamp(240.0, 320.0);
    final narrow = media.size.width < 360;

    return Scaffold(
      resizeToAvoidBottomInset: true,
      body: Stack(
        children: [
          // Brend foni — tepada, kartaning orqasida.
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: headerHeight + media.padding.top,
            child: const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [AppColors.primaryDark, AppColors.brand, Color(0xFF0098E0)],
                ),
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(32)),
              ),
            ),
          ),
          SafeArea(
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(
                  narrow ? 14 : 20, 28, narrow ? 14 : 20, 20),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 440),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const _BrandHeader(),
                      const SizedBox(height: 22),
                      _Card(
                        narrow: narrow,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(
                              'Tizimga kirish',
                              style: theme.textTheme.headlineSmall
                                  ?.copyWith(fontWeight: FontWeight.w800),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              _role == 0
                                  ? 'Telefon raqamingiz va PIN-kod bilan'
                                  : 'Biznes egasining login va paroli bilan',
                              style: theme.textTheme.bodyMedium?.copyWith(
                                  color: context.colorTextSecondary),
                            ),
                            const SizedBox(height: 18),
                            _RoleToggle(
                              value: _role,
                              onChanged: (v) => setState(() => _role = v),
                            ),
                            const SizedBox(height: 20),
                            if (!_restored)
                              const SizedBox(height: 180)
                            else
                              AnimatedSwitcher(
                                duration: const Duration(milliseconds: 200),
                                child: _role == 0
                                    ? _EmployeeLoginForm(
                                        key: const ValueKey('emp'),
                                        service: _service,
                                        initialPhone: _lastPhone,
                                      )
                                    : _OwnerLoginForm(
                                        key: const ValueKey('owner'),
                                        service: _service,
                                      ),
                              ),
                          ],
                        ),
                      ),
                      if (_installHint) ...[
                        const SizedBox(height: 14),
                        _InstallHint(onClose: _closeInstallHint),
                      ],
                      const SizedBox(height: 20),
                      const _Footer(),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _BrandHeader extends StatelessWidget {
  const _BrandHeader();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.16),
            borderRadius: BorderRadius.circular(22),
          ),
          child: const CscrmMark(size: 64),
        ),
        const SizedBox(height: 14),
        Text(
          AppBranding.name,
          style: theme.textTheme.headlineMedium?.copyWith(
            color: Colors.white,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.5,
          ),
        ),
        const SizedBox(height: 4),
        Text(
          AppBranding.tagline,
          textAlign: TextAlign.center,
          style: theme.textTheme.bodyMedium
              ?.copyWith(color: Colors.white.withValues(alpha: 0.85)),
        ),
      ],
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.child, required this.narrow});

  final Widget child;
  final bool narrow;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: EdgeInsets.fromLTRB(narrow ? 16 : 20, 22, narrow ? 16 : 20, 22),
      decoration: BoxDecoration(
        color: context.colorSurface,
        borderRadius: BorderRadius.circular(Radii.xl),
        border: Border.all(color: context.colorBorder),
        boxShadow: dark
            ? null
            : [
                BoxShadow(
                  color: AppColors.primaryDark.withValues(alpha: 0.08),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
      ),
      child: child,
    );
  }
}

class _RoleToggle extends StatelessWidget {
  const _RoleToggle({required this.value, required this.onChanged});

  final int value;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      // Tor ekranda (320 px) belgilar sig'maydi — faqat yozuv qoladi.
      builder: (context, box) {
        final icons = box.maxWidth >= 290;
        return Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: context.colorSurfaceMuted,
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            children: [
              _segment(context, 'Xodim', icons ? Icons.badge_outlined : null, 0),
              _segment(context, 'Boshqaruvchi',
                  icons ? Icons.storefront_outlined : null, 1),
            ],
          ),
        );
      },
    );
  }

  Widget _segment(
      BuildContext context, String label, IconData? icon, int index) {
    final selected = value == index;
    final color = selected ? AppColors.primary : context.colorTextSecondary;
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: () => onChanged(index),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: const EdgeInsets.symmetric(vertical: 11),
            decoration: BoxDecoration(
              color: selected ? context.colorSurface : Colors.transparent,
              borderRadius: BorderRadius.circular(11),
              boxShadow: selected
                  ? [
                      BoxShadow(
                        color: Colors.black.withValues(alpha: 0.07),
                        blurRadius: 8,
                        offset: const Offset(0, 2),
                      ),
                    ]
                  : null,
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 18, color: color),
                  const SizedBox(width: 6),
                ],
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13.5,
                      color: color,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Kirish muvaffaqiyatli bo'lgach sessiyani saqlab, asosiy ekranga o'tadi.
Future<void> _completeSignIn(
  BuildContext context,
  SignInResult result, {
  required int role,
  String? phone,
}) async {
  final session = result.isOwner
      ? Session.owner(
          tenantId: result.tenantId,
          tenantName: result.tenantName,
          userId: result.userId,
          displayName: result.displayName,
        )
      : Session.employee(
          tenantId: result.tenantId,
          tenantName: result.tenantName,
          userId: result.userId,
          employeeId: result.employeeId ?? '',
          displayName: result.displayName,
          access: result.access,
        );

  await SessionService().save(session);
  final prefs = await SharedPreferences.getInstance();
  await prefs.setInt(_kLastRole, role);
  if (phone != null) await prefs.setString(_kLastPhone, phone);
  // Parollar menejeriga: "saqlab qo'yaymi?" deb so'rasin.
  TextInput.finishAutofillContext();
  if (!context.mounted) return;

  Navigator.of(context).pushAndRemoveUntil(
    MaterialPageRoute(
      builder: (_) => LicenseGate(
        tenantId: result.tenantId,
        isOwner: result.isOwner,
        child: HomeShell(session: session),
      ),
    ),
    (route) => false,
  );
}

/// Kirish tugmasi holatlari uchun umumiy mantiq: yuklanish, server
/// uyg'onayotgani (4 soniyadan keyin) va xato.
mixin _SubmitState<T extends StatefulWidget> on State<T> {
  var loading = false;
  var slow = false;
  String? error;
  Timer? _slowTimer;

  void startLoading() {
    _slowTimer?.cancel();
    _slowTimer = Timer(const Duration(seconds: 4), () {
      if (mounted && loading) setState(() => slow = true);
    });
    setState(() {
      loading = true;
      slow = false;
      error = null;
    });
  }

  void stopLoading({String? failure}) {
    _slowTimer?.cancel();
    if (!mounted) return;
    setState(() {
      loading = false;
      slow = false;
      error = failure;
    });
  }

  @override
  void dispose() {
    _slowTimer?.cancel();
    super.dispose();
  }
}

// ---------------------------------------------------------------------------
// Xodim
// ---------------------------------------------------------------------------

class _EmployeeLoginForm extends StatefulWidget {
  const _EmployeeLoginForm({
    super.key,
    required this.service,
    required this.initialPhone,
  });

  final SignInBackend service;

  /// Oxirgi kirgan raqam — 9 ta mahalliy raqam ("901234567").
  final String initialPhone;

  @override
  State<_EmployeeLoginForm> createState() => _EmployeeLoginFormState();
}

class _EmployeeLoginFormState extends State<_EmployeeLoginForm>
    with _SubmitState {
  late final _phoneCtrl = TextEditingController(
    text: LocalPhoneFormatter.format(widget.initialPhone),
  );
  final _pinCtrl = TextEditingController();
  final _pinFocus = FocusNode();

  String get _localDigits => _phoneCtrl.text.replaceAll(RegExp(r'\D'), '');
  bool get _phoneComplete => _localDigits.length == 9;
  bool get _canSubmit => _phoneComplete && isPinInput(_pinCtrl.text);

  @override
  void dispose() {
    _phoneCtrl.dispose();
    _pinCtrl.dispose();
    _pinFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (loading) return;
    if (!_phoneComplete) {
      setState(() => error = 'Telefon raqamini to\'liq kiriting');
      return;
    }
    if (!isPinInput(_pinCtrl.text)) {
      setState(() => error = 'PIN-kodni kiriting');
      _pinFocus.requestFocus();
      return;
    }
    FocusScope.of(context).unfocus();
    startLoading();
    final phone = '+998$_localDigits';
    final pin = _pinCtrl.text;
    try {
      await _attempt(phone, pin);
    } on TenantChoiceRequired catch (e) {
      // Bir raqam bir nechta biznesga bog'langan — qaysi biri ekanini
      // so'raymiz.
      if (!mounted) return;
      final chosen = await showDialog<TenantChoice>(
        context: context,
        builder: (_) => _TenantPickerDialog(choices: e.choices),
      );
      if (chosen == null) {
        stopLoading();
        return;
      }
      try {
        await _attempt(phone, pin, tenantId: chosen.tenantId);
      } on AuthFailure catch (e) {
        _fail(e.message);
      } catch (_) {
        _fail('Kutilmagan xatolik. Qayta urining.');
      }
    } on AuthFailure catch (e) {
      _fail(e.message);
    } catch (_) {
      _fail('Kutilmagan xatolik. Qayta urining.');
    }
  }

  Future<void> _attempt(String phone, String pin, {String? tenantId}) async {
    final result = await widget.service.employeeSignIn(
      phone: phone,
      pin: pin,
      tenantId: tenantId,
    );
    if (!mounted) return;
    await _completeSignIn(context, result, role: 0, phone: _localDigits);
  }

  void _fail(String message) {
    _pinCtrl.clear();
    stopLoading(failure: message);
    _pinFocus.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    return AutofillGroup(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _phoneCtrl,
            enabled: !loading,
            keyboardType: TextInputType.phone,
            textInputAction: TextInputAction.next,
            autofillHints: const [AutofillHints.username],
            inputFormatters: [LocalPhoneFormatter()],
            onChanged: (_) => setState(() => error = null),
            onSubmitted: (_) => _pinFocus.requestFocus(),
            decoration: InputDecoration(
              labelText: t('Telefon raqami'),
              hintText: '90 123 45 67',
              prefixIcon: const Icon(Icons.phone_outlined),
              prefixText: '+998 ',
            ),
          ),
          const SizedBox(height: 14),
          PinField(
            controller: _pinCtrl,
            focusNode: _pinFocus,
            enabled: !loading,
            autofillHints: const [AutofillHints.password],
            onChanged: (_) => setState(() => error = null),
            onSubmitted: (_) => _submit(),
          ),
          if (error != null) ...[
            const SizedBox(height: 14),
            _ErrorBanner(message: error!),
          ],
          const SizedBox(height: 18),
          _SubmitButton(
            loading: loading,
            enabled: _canSubmit,
            onPressed: _submit,
          ),
          if (slow) const _SlowServerNote(),
          const SizedBox(height: 10),
          Text(
            'PIN-kodni unutgan bo\'lsangiz — boshqaruvchingiz yangisini beradi.',
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class _TenantPickerDialog extends StatelessWidget {
  const _TenantPickerDialog({required this.choices});

  final List<TenantChoice> choices;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Qaysi biznes?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Bu raqam bir nechta biznesga bog\'langan. Kirmoqchi bo\'lganingizni '
            'tanlang.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
          for (final choice in choices)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.storefront_rounded),
              title: Text(choice.name),
              onTap: () => Navigator.of(context).pop(choice),
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('Bekor qilish'),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Boshqaruvchi (biznes egasi)
// ---------------------------------------------------------------------------

class _OwnerLoginForm extends StatefulWidget {
  const _OwnerLoginForm({super.key, required this.service});

  final SignInBackend service;

  @override
  State<_OwnerLoginForm> createState() => _OwnerLoginFormState();
}

class _OwnerLoginFormState extends State<_OwnerLoginForm> with _SubmitState {
  final _loginCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  final _passFocus = FocusNode();

  var _obscure = true;

  bool get _canSubmit =>
      _loginCtrl.text.trim().isNotEmpty && _passCtrl.text.isNotEmpty;

  @override
  void dispose() {
    _loginCtrl.dispose();
    _passCtrl.dispose();
    _passFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (loading) return;
    final login = _loginCtrl.text.trim();
    final pass = _passCtrl.text;
    if (login.isEmpty || pass.isEmpty) {
      setState(() => error = 'Login va parolni kiriting');
      return;
    }
    FocusScope.of(context).unfocus();
    startLoading();
    try {
      final result =
          await widget.service.ownerSignIn(login: login, password: pass);
      if (!mounted) return;
      await _completeSignIn(context, result, role: 1);
    } on AuthFailure catch (e) {
      _passCtrl.clear();
      stopLoading(failure: e.message);
    } catch (_) {
      stopLoading(failure: 'Kutilmagan xatolik. Qayta urining.');
    }
  }

  @override
  Widget build(BuildContext context) {
    return AutofillGroup(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _loginCtrl,
            enabled: !loading,
            textInputAction: TextInputAction.next,
            autocorrect: false,
            enableSuggestions: false,
            keyboardType: TextInputType.visiblePassword,
            autofillHints: const [AutofillHints.username],
            onChanged: (_) => setState(() => error = null),
            onSubmitted: (_) => _passFocus.requestFocus(),
            decoration: InputDecoration(
              labelText: t('Login'),
              prefixIcon: const Icon(Icons.person_outline_rounded),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _passCtrl,
            focusNode: _passFocus,
            enabled: !loading,
            obscureText: _obscure,
            autocorrect: false,
            enableSuggestions: false,
            enableIMEPersonalizedLearning: false,
            textInputAction: TextInputAction.done,
            autofillHints: const [AutofillHints.password],
            onChanged: (_) => setState(() => error = null),
            onSubmitted: (_) => _submit(),
            decoration: InputDecoration(
              labelText: t('Parol'),
              prefixIcon: const Icon(Icons.lock_outline_rounded),
              suffixIcon: IconButton(
                tooltip: t(_obscure ? 'Ko\'rsatish' : 'Yashirish'),
                icon: Icon(_obscure
                    ? Icons.visibility_outlined
                    : Icons.visibility_off_outlined),
                onPressed: () => setState(() => _obscure = !_obscure),
              ),
            ),
          ),
          if (error != null) ...[
            const SizedBox(height: 14),
            _ErrorBanner(message: error!),
          ],
          const SizedBox(height: 18),
          _SubmitButton(
            loading: loading,
            enabled: _canSubmit,
            onPressed: _submit,
          ),
          if (slow) const _SlowServerNote(),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Umumiy qismlar
// ---------------------------------------------------------------------------

class _SubmitButton extends StatelessWidget {
  const _SubmitButton({
    required this.loading,
    required this.enabled,
    required this.onPressed,
  });

  final bool loading;
  final bool enabled;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return FilledButton(
      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
      onPressed: enabled && !loading ? onPressed : null,
      child: loading
          ? const SizedBox(
              width: 22,
              height: 22,
              child: CircularProgressIndicator(
                strokeWidth: 2.4,
                color: Colors.white,
              ),
            )
          : const Text('Kirish'),
    );
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      liveRegion: true,
      child: Container(
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
        decoration: BoxDecoration(
          color: AppColors.danger.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.danger.withValues(alpha: 0.3)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.error_outline_rounded,
                color: AppColors.danger, size: 20),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                message,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: AppColors.danger,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Render bepul tarifida server bir muddat ishlatilmasa "uxlaydi" —
/// birinchi so'rov uni uyg'otadi (yarim daqiqagacha). Foydalanuvchi
/// ilova qotib qoldi deb o'ylamasin.
class _SlowServerNote extends StatelessWidget {
  const _SlowServerNote();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: Text(
        'Server ishga tushmoqda — bu yarim daqiqagacha cho\'zilishi mumkin. '
        'Iltimos, kuting.',
        textAlign: TextAlign.center,
        style: Theme.of(context).textTheme.bodySmall,
      ),
    );
  }
}

/// iPhone Safari: veb-versiyani bosh ekranga qo'shish yo'li.
class _InstallHint extends StatelessWidget {
  const _InstallHint({required this.onClose});

  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
      decoration: BoxDecoration(
        color: context.colorSurface,
        borderRadius: BorderRadius.circular(Radii.lg),
        border: Border.all(color: context.colorBorder),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Padding(
            padding: EdgeInsets.only(top: 2),
            child: Icon(Icons.add_to_home_screen_rounded,
                color: AppColors.primary, size: 22),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Ilova kabi ishlating', style: theme.textTheme.titleSmall),
                const SizedBox(height: 4),
                Text.rich(
                  TextSpan(
                    style: theme.textTheme.bodySmall?.copyWith(height: 1.4),
                    children: const [
                      TextSpan(text: 'Safari pastidagi '),
                      WidgetSpan(
                        alignment: PlaceholderAlignment.middle,
                        child: Icon(Icons.ios_share_rounded, size: 16),
                      ),
                      TextSpan(text: ' «Ulashish» tugmasini bosing va '),
                      TextSpan(
                        text: '«Bosh ekranga qo\'shish»',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      TextSpan(text: 'ni tanlang. CSCRM belgisi telefoningiz '
                          'ekranida paydo bo\'ladi.'),
                    ],
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: t('Yopish'),
            visualDensity: VisualDensity.compact,
            onPressed: onClose,
            icon: const Icon(Icons.close_rounded, size: 18),
          ),
        ],
      ),
    );
  }
}

class _Footer extends StatelessWidget {
  const _Footer();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Text('Hali hisobingiz yo\'qmi?', style: theme.textTheme.bodySmall),
        TextButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => const RegisterBusinessScreen()),
          ),
          child: const Text('Biznesni ro\'yxatdan o\'tkazish'),
        ),
        const SizedBox(height: 4),
        TextButton.icon(
          style: TextButton.styleFrom(
            foregroundColor: context.colorTextSecondary,
          ),
          onPressed: () => openExternalLink(context, AppBranding.supportTelegram),
          icon: const Icon(Icons.support_agent_rounded, size: 18),
          label: const Text('Yordam kerakmi? Telegram orqali yozing'),
        ),
        FutureBuilder<String?>(
          future: AppVersion.version(),
          builder: (context, snap) => snap.data == null
              ? const SizedBox(height: 16)
              : Text(
                  'Versiya ${snap.data}',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: context.colorTextTertiary),
                ),
        ),
      ],
    );
  }
}

/// Mahalliy raqam "90 123 45 67" ko'rinishida (oldidagi +998 — maydon
/// prefiksida). To'liq raqam qo'yilsa (+998 90 ...) — 998 olib tashlanadi.
class LocalPhoneFormatter extends TextInputFormatter {
  static String format(String input) {
    var digits = input.replaceAll(RegExp(r'\D'), '');
    if (digits.length > 9 && digits.startsWith('998')) {
      digits = digits.substring(3);
    }
    if (digits.length > 9) digits = digits.substring(0, 9);
    final out = StringBuffer();
    for (var i = 0; i < digits.length; i++) {
      if (i == 2 || i == 5 || i == 7) out.write(' ');
      out.write(digits[i]);
    }
    return out.toString();
  }

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final text = format(newValue.text);
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
  }
}
