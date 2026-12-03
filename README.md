# HAIZ Intelligence R10 · 可恢复研究归档

本分支只存放 2,000 组 RBT3 GPLinker 的研究快照。归档包含父模型、新增头、优化器、调度器、随机状态、数据谱系、词表、INT8 ONNX 和许可。

```sh
sha256sum -c PARTS.sha256
cat checkpoint.tar.gz.part* > haiz-r10-gplinker-checkpoint-and-onnx.tar.gz
sha256sum -c ARCHIVE.sha256
mkdir -p r10-checkpoint
tar -xzf haiz-r10-gplinker-checkpoint-and-onnx.tar.gz -C r10-checkpoint
```

训练、恢复与检查脚本在独立研发分支。实验使用继承权重和虚构校园语义。此快照不含 UD 迁移权重或学生数据。
