import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'core/deep_linking/deep_link_handler.dart';
import 'core/di/injection.dart';
import 'core/offline/connectivity_bloc.dart';
import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';
import 'services/app_update_service.dart';

class RideFlowApp extends StatefulWidget {
  const RideFlowApp({super.key});

  @override
  State<RideFlowApp> createState() => _RideFlowAppState();
}

class _RideFlowAppState extends State<RideFlowApp> with WidgetsBindingObserver {
  late final AppRouter _appRouter;
  late final DeepLinkHandler _deepLinkHandler;
  late final AppUpdateService _appUpdateService;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);

    _appRouter = getIt<AppRouter>();
    _deepLinkHandler = getIt<DeepLinkHandler>();
    _appUpdateService = getIt<AppUpdateService>();

    // Initialize deep linking
    _deepLinkHandler.initialize(_appRouter.router);

    // Check for app updates on launch
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _checkForUpdates();
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _deepLinkHandler.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      // Check for updates when app resumes
      _checkForUpdates();
      // Trigger sync when coming back online
      getIt<ConnectivityBloc>().add(CheckConnectivity());
    }
  }

  Future<void> _checkForUpdates() async {
    final updateInfo = await _appUpdateService.checkForUpdate();
    if (updateInfo != null && updateInfo.isUpdateRequired && mounted) {
      _appUpdateService.showUpdateDialog(context, updateInfo);
    }
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => getIt<ConnectivityBloc>()..add(StartConnectivityMonitoring()),
      child: BlocBuilder<ConnectivityBloc, ConnectivityState>(
        builder: (context, connectivityState) {
          return MaterialApp.router(
            title: 'RideFlow',
            debugShowCheckedModeBanner: false,
            theme: AppTheme.light,
            darkTheme: AppTheme.dark,
            themeMode: ThemeMode.system,
            routerConfig: _appRouter.router,
            builder: (context, child) {
              return Stack(
                children: [
                  child ?? const SizedBox.shrink(),
                  // Offline indicator overlay
                  if (!connectivityState.isConnected)
                    const Positioned(
                      top: 0,
                      left: 0,
                      right: 0,
                      child: SafeArea(
                        child: OfflineIndicator(),
                      ),
                    ),
                ],
              );
            },
          );
        },
      ),
    );
  }
}

class OfflineIndicator extends StatelessWidget {
  const OfflineIndicator({super.key});

  @override
  Widget build(BuildContext context) {
    return Material(
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 16),
        color: Colors.orange.shade700,
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Icon(
              Icons.cloud_off,
              color: Colors.white,
              size: 18,
            ),
            const SizedBox(width: 8),
            const Text(
              'You are offline',
              style: TextStyle(
                color: Colors.white,
                fontSize: 14,
                fontWeight: FontWeight.w500,
              ),
            ),
            const Spacer(),
            BlocBuilder<ConnectivityBloc, ConnectivityState>(
              builder: (context, state) {
                if (state.pendingSyncCount > 0) {
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.2),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '${state.pendingSyncCount} pending',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12,
                      ),
                    ),
                  );
                }
                return const SizedBox.shrink();
              },
            ),
          ],
        ),
      ),
    );
  }
}
