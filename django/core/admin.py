"""Django Admin for IdrokReads content management (P2).

Content editors manage stories, pages, quiz questions, news, guides and
subscription plans here. Saving exports the server-only seed so the
grading catalog and a fresh checkout stay in sync.

The parent User admin also handles forgotten passwords (no SMTP needed):
either generate a one-time reset link and send it over Telegram, or set a
new password directly on the user form.
"""

import time

from django import forms
from django.conf import settings
from django.contrib import admin
from django.utils import timezone

from . import content
from .control import approve_request_record
from .helpers import digest, new_token, password_hash
from .models import (
    AuditLog,
    Guide,
    NewsItem,
    PasswordResetToken,
    Question,
    Session,
    Story,
    StoryPage,
    Subscription,
    SubscriptionPlan,
    SubscriptionRequest,
    User,
)


class ParentUserAdminForm(forms.ModelForm):
    """Adds a transient 'new password' field; the hash itself stays read-only."""

    new_password = forms.CharField(
        label="Yangi parol o‘rnatish (bo‘sh qoldirsangiz o‘zgarmaydi)",
        required=False,
        widget=forms.PasswordInput(render_value=False),
        min_length=12,
        max_length=128,
        help_text="Saqlaganda barcha eski sessiyalar chiqarib yuboriladi.",
    )

    class Meta:
        model = User
        fields = ("email", "phone", "name", "password_enabled", "is_staff")


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("email", "phone", "children_count", "is_staff", "password_enabled", "created_at")
    list_filter = ("is_staff", "password_enabled")
    search_fields = ("email", "phone", "name", "uid")
    readonly_fields = ("uid", "password_hash", "created_at", "last_login_at")
    form = ParentUserAdminForm
    actions = ("create_reset_links",)

    @admin.display(description="Farzandlar")
    def children_count(self, user):
        return user.children.count()

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        secret = form.cleaned_data.get("new_password")
        if secret:
            obj.password_hash = password_hash(secret)
            obj.password_enabled = True
            obj.save(update_fields=["password_hash", "password_enabled"])
            Session.objects.filter(user=obj).delete()
            self.message_user(
                request,
                f"{obj.email} uchun parol yangilandi va barcha sessiyalar "
                "yopildi. Yangi parolni Telegram orqali bildiring.",
            )

    @admin.action(description="🔑 Bir martalik tiklash havolasi yaratish (30 daqiqa)")
    def create_reset_links(self, request, queryset):
        lines = []
        for user in queryset:
            PasswordResetToken.objects.filter(
                user=user, used_at__isnull=True
            ).update(used_at=timezone.now())
            token = new_token()
            PasswordResetToken.objects.create(
                token_hash=digest(token),
                user=user,
                expires_at=int(time.time() * 1000) + PasswordResetToken.RESET_TTL_MS,
            )
            lines.append(
                f"{user.email}: {settings.WBOOKS_SITE_URL}/parent/login?reset={token}"
            )
        self.message_user(
            request,
            "Havolalar tayyor (30 daqiqa, bir marta). Foydalanuvchiga "
            "Telegram orqali yuboring:\n\n" + "\n\n".join(lines),
        )


@admin.register(PasswordResetToken)
class PasswordResetTokenAdmin(admin.ModelAdmin):
    list_display = ("user", "created_at", "expires_at", "used_at")
    list_filter = ("used_at",)
    readonly_fields = ("token_hash", "user", "created_at")
    search_fields = ("user__email",)


class StoryPageInline(admin.TabularInline):
    model = StoryPage
    extra = 1
    ordering = ("order",)


class QuestionInline(admin.TabularInline):
    model = Question
    extra = 1
    ordering = ("order",)
    fields = ("qid", "order", "prompt", "options", "answer", "explanation")


@admin.register(Story)
class StoryAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "status", "price", "age_min", "age_max", "minutes", "order")
    list_filter = ("category", "status", "price")
    search_fields = ("story_id", "slug", "title")
    inlines = [StoryPageInline, QuestionInline]
    readonly_fields = ("updated_at",)
    ordering = ("order", "title")

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        try:
            content.export_library()
        except RuntimeError as error:
            self.message_user(request, str(error), level="ERROR")

    def delete_model(self, request, obj):
        super().delete_model(request, obj)
        try:
            content.export_library()
        except RuntimeError:
            pass

    def delete_queryset(self, request, queryset):
        super().delete_queryset(request, queryset)
        try:
            content.export_library()
        except RuntimeError:
            pass


@admin.register(NewsItem)
class NewsItemAdmin(admin.ModelAdmin):
    list_display = ("title", "active", "order", "created_at")
    list_filter = ("active",)
    search_fields = ("title", "body")


@admin.register(Guide)
class GuideAdmin(admin.ModelAdmin):
    list_display = ("title", "section", "active", "order")
    list_filter = ("section", "active")
    search_fields = ("title", "body")


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ("name", "price", "period", "max_children", "featured", "active", "order")
    list_filter = ("active", "featured")
    ordering = ("order", "slug")


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ("user", "plan", "provider", "created_at", "expires_at")
    list_filter = ("provider", "plan")
    ordering = ("-expires_at",)


@admin.register(SubscriptionRequest)
class SubscriptionRequestAdmin(admin.ModelAdmin):
    """Backup review path — the primary workflow is the staff panel."""

    list_display = ("user", "plan", "status", "name", "contact", "created_at", "reviewed_at")
    list_filter = ("status", "plan")
    search_fields = ("user__email", "user__phone", "contact", "name")
    readonly_fields = (
        "user", "plan", "name", "contact", "note", "created_at", "reviewed_at", "reviewed_by",
    )
    actions = ("approve_requests",)

    @admin.action(description="✅ Tasdiqlash — obuna avtomatik yaratiladi")
    def approve_requests(self, request, queryset):
        approved = 0
        skipped = 0
        for req in queryset.filter(status="pending").select_related("plan", "user"):
            if req.plan_id is None:
                # "Maslahat kerak" rows carry no plan; staff grants one manually.
                skipped += 1
                continue
            approve_request_record(req, actor=None, note="Django /admin orqali")
            approved += 1
        message = f"{approved} ta ariza tasdiqlandi, obunalar yaratildi."
        if skipped:
            message += f" {skipped} ta maslahat arizasi o‘tkazib yuborildi."
        self.message_user(request, message)


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("action", "actor", "target_user", "created_at")
    list_filter = ("action",)
    search_fields = ("actor__email", "target_user__email")
    readonly_fields = ("actor", "action", "target_user", "detail", "created_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("prompt", "story", "is_general", "order")
    list_filter = ("is_general",)
    search_fields = ("prompt", "qid")

    def _export(self, request):
        try:
            content.export_library()
        except RuntimeError as error:
            self.message_user(request, str(error), level="ERROR")

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        self._export(request)

    def delete_model(self, request, obj):
        super().delete_model(request, obj)
        self._export(request)

    def delete_queryset(self, request, queryset):
        super().delete_queryset(request, queryset)
        self._export(request)
